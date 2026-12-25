"use client";

import {
  type AdminUser,
  MAX_USER_SEARCH_LENGTH,
  STORED_ROLES,
  type RoleChange,
} from "@music/schemas";
import { useFormatter, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { listRoleChanges, listUsers, updateRole } from "@/lib/admin";
import { type UserFilters, pageOf, parseUserFilters } from "@/lib/admin-filters";
import { useAction } from "@/lib/use-action";
import { useApi } from "@/lib/use-api";
import { Alert } from "../alert";
import { Avatar } from "../avatar";
import { Icon } from "../icon";
import { AdminHeader } from "./admin-shell";
import { Loading, Pagination, PendingBadge, RoleBadge, useDayLabel } from "./admin-common";

type Change = { user: AdminUser; role: "LISTENER" | "ADMIN" };

const TH = "text-soft border-line border-b px-3 py-2.5 text-left text-xs font-semibold";
const TD = "border-line border-b px-3 py-3 align-middle text-sm";

export function AdminUsers() {
  const t = useTranslations("Admin");
  const roles = useTranslations("Profile.roles");
  const router = useRouter();
  const params = useSearchParams();
  const filters = parseUserFilters(params);
  const historyPage = pageOf(params, "historyPage");
  const users = useApi(() => listUsers(filters), `${filters.q}|${filters.role}|${filters.page}`);
  const history = useApi(() => listRoleChanges(historyPage), String(historyPage));
  const [change, setChange] = useState<Change | null>(null);
  const [done, setDone] = useState<string | null>(null);

  /** Cambia la dirección sin añadir una entrada al historial por cada letra escrita. */
  function setParams(changes: Record<string, string | number | undefined>) {
    const query: Record<string, string> = {};
    const next = { q: filters.q, role: filters.role, page: filters.page, historyPage, ...changes };
    for (const [name, value] of Object.entries(next)) {
      const isFirstPage = (name === "page" || name === "historyPage") && value === 1;
      if (value !== undefined && value !== "" && !isFirstPage) {
        query[name] = String(value);
      }
    }
    router.replace({ pathname: "/admin/users", query }, { scroll: false });
  }

  return (
    <>
      <AdminHeader title={t("nav.users")} intro={t("users.intro")}>
        <Filters filters={filters} onChange={(changes) => setParams({ ...changes, page: 1 })} />
      </AdminHeader>

      {done && (
        <p role="status" className="bg-tint mt-4 rounded-xl px-3.5 py-3 text-sm">
          {done}
        </p>
      )}

      <section className="pt-4">
        <Loading state={users.state} onRetry={users.reload}>
          {(list) => (
            <>
              <p className="text-soft mb-2 text-sm">{t("users.count", { count: list.total })}</p>
              {list.items.length === 0 ? (
                <p className="text-soft py-8 text-center">{t("users.empty")}</p>
              ) : (
                <UserList users={list.items} onChange={(user, role) => setChange({ user, role })} />
              )}
              <Pagination
                page={list.page}
                total={list.total}
                onPage={(page) => setParams({ page })}
              />
            </>
          )}
        </Loading>
      </section>

      <section className="pt-10">
        <h2 className="font-display text-2xl">{t("users.history.title")}</h2>
        <p className="text-soft mb-3 text-sm">{t("users.history.intro")}</p>
        <Loading state={history.state} onRetry={history.reload}>
          {(list) => (
            <>
              <History lines={list.items} />
              <Pagination
                page={list.page}
                total={list.total}
                onPage={(page) => setParams({ historyPage: page })}
              />
            </>
          )}
        </Loading>
      </section>

      <ConfirmRole
        change={change}
        onClose={() => setChange(null)}
        onDone={(user) => {
          setChange(null);
          setDone(
            t("users.changed", {
              name: user.displayName,
              role: roles(user.role),
            }),
          );
          users.reload();
          history.reload();
        }}
      />
    </>
  );
}

function Filters({
  filters,
  onChange,
}: {
  filters: UserFilters;
  onChange: (changes: Partial<Record<"q" | "role", string | undefined>>) => void;
}) {
  const t = useTranslations("Admin.users");
  const roles = useTranslations("Profile.roles");
  const [q, setQ] = useState(filters.q);
  const typing = useRef(false);

  // Espera a que deje de escribir para buscar.
  useEffect(() => {
    if (!typing.current) return;
    const timer = setTimeout(() => onChange({ q }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <label className="border-control bg-raised focus-within:outline-accent flex min-h-11 flex-1 items-center gap-2 rounded-full border px-4 focus-within:outline-2">
        <Icon name="search" className="text-soft size-5" />
        <span className="sr-only">{t("search")}</span>
        <input
          type="search"
          value={q}
          maxLength={MAX_USER_SEARCH_LENGTH}
          placeholder={t("search")}
          onChange={(event) => {
            typing.current = true;
            setQ(event.target.value);
          }}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none"
        />
      </label>
      <label className="border-control bg-raised flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold">
        {t("role")}:
        <select
          value={filters.role ?? ""}
          onChange={(event) => onChange({ role: event.target.value || undefined })}
          className="bg-transparent py-2"
        >
          <option value="">{t("allRoles")}</option>
          {STORED_ROLES.map((role) => (
            <option key={role} value={role}>
              {roles(role)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function UserList({
  users,
  onChange,
}: {
  users: AdminUser[];
  onChange: (user: AdminUser, role: "LISTENER" | "ADMIN") => void;
}) {
  const t = useTranslations("Admin.users");
  const format = useFormatter();
  const day = useDayLabel();
  const created = (user: AdminUser) =>
    format.dateTime(new Date(user.createdAt), { dateStyle: "medium" });

  return (
    <>
      {/* En pantallas estrechas, tarjetas. */}
      <ul className="flex flex-col gap-3 md:hidden">
        {users.map((user) => (
          <li
            key={user.id}
            className="border-line bg-surface flex flex-col gap-3 rounded-2xl border p-4"
          >
            <Person user={user} />
            <div className="flex flex-wrap items-center gap-2">
              <RoleBadge role={user.role} />
              {user.onboardingPending && <PendingBadge />}
            </div>
            <dl className="text-soft grid grid-cols-2 gap-1 text-xs">
              <dt>{t("createdAt")}</dt>
              <dd className="text-text">{created(user)}</dd>
              <dt>{t("lastUsed")}</dt>
              <dd className="text-text">{day(user.lastUsedAt)}</dd>
            </dl>
            <RoleAction user={user} onChange={onChange} />
          </li>
        ))}
      </ul>

      <div className="border-line bg-raised hidden overflow-hidden rounded-2xl border md:block">
        <table className="w-full border-collapse">
          <thead className="bg-surface">
            <tr>
              <th scope="col" className={TH}>
                {t("user")}
              </th>
              <th scope="col" className={TH}>
                {t("role")}
              </th>
              <th scope="col" className={TH}>
                {t("createdAt")}
              </th>
              <th scope="col" className={TH}>
                {t("lastUsed")}
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td className={TD}>
                  <Person user={user} />
                </td>
                <td className={TD}>
                  <span className="flex flex-wrap gap-1.5">
                    <RoleBadge role={user.role} />
                    {user.onboardingPending && <PendingBadge />}
                  </span>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{created(user)}</td>
                <td className={`${TD} whitespace-nowrap`}>{day(user.lastUsedAt)}</td>
                <td className={`${TD} text-right`}>
                  <RoleAction user={user} onChange={onChange} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Person({ user }: { user: Pick<AdminUser, "displayName" | "email" | "avatarUrl"> }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={user.displayName} url={user.avatarUrl} className="size-9 text-xs" />
      <span className="min-w-0">
        <b className="block font-semibold break-words">{user.displayName}</b>
        <span className="text-soft block text-xs break-all">{user.email}</span>
      </span>
    </span>
  );
}

/** El SuperAdmin no tiene botones; quien no ha aceptado los textos no se puede nombrar. */
function RoleAction({
  user,
  onChange,
}: {
  user: AdminUser;
  onChange: (user: AdminUser, role: "LISTENER" | "ADMIN") => void;
}) {
  const t = useTranslations("Admin.users");
  if (user.role === "SUPERADMIN") return null;
  if (user.role === "ADMIN") {
    return (
      <button
        type="button"
        className="btn-outline min-h-11 px-4 text-sm"
        onClick={() => onChange(user, "LISTENER")}
      >
        {t("removeAdmin")}
      </button>
    );
  }
  if (user.onboardingPending) return <span className="text-soft text-xs">{t("mustAccept")}</span>;
  return (
    <button
      type="button"
      className="btn-outline min-h-11 px-4 text-sm"
      onClick={() => onChange(user, "ADMIN")}
    >
      {t("makeAdmin")}
    </button>
  );
}

function ConfirmRole({
  change,
  onClose,
  onDone,
}: {
  change: Change | null;
  onClose: () => void;
  onDone: (user: AdminUser) => void;
}) {
  const t = useTranslations("Admin.users");
  const errors = useTranslations("Errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { pending, error, run } = useAction();

  useEffect(() => {
    if (change !== null && !dialog.current?.open) dialog.current?.showModal();
    if (change === null) dialog.current?.close();
  }, [change]);

  const making = change?.role === "ADMIN";
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="bg-page text-text m-auto mb-0 w-full max-w-none rounded-t-3xl shadow-2xl backdrop:bg-black/55 sm:mb-auto sm:max-w-md sm:rounded-3xl"
    >
      {change && (
        <div className="flex flex-col gap-4 px-5 pt-5 pb-8 sm:p-6">
          <h2 id={titleId} className="font-display text-3xl">
            {making ? t("confirm.makeTitle") : t("confirm.removeTitle")}
          </h2>
          <div className="border-line bg-raised rounded-xl border p-3">
            <Person user={change.user} />
          </div>
          <p className="text-soft text-sm">
            {making ? t("confirm.makeText") : t("confirm.removeText")}
          </p>
          {error && <Alert>{errors(error)}</Alert>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn-outline" onClick={() => dialog.current?.close()}>
              {t("confirm.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={() =>
                void run(async () => onDone(await updateRole(change.user.id, change.role)))
              }
            >
              {making ? t("makeAdmin") : t("removeAdmin")}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

function History({ lines }: { lines: RoleChange[] }) {
  const t = useTranslations("Admin.users.history");
  const roles = useTranslations("Profile.roles");
  const format = useFormatter();
  if (lines.length === 0) return <p className="text-soft py-6 text-center">{t("empty")}</p>;

  const when = (line: RoleChange) =>
    format.dateTime(new Date(line.createdAt), { dateStyle: "medium", timeStyle: "short" });
  const who = (person: RoleChange["user"]) =>
    person ? person.displayName : <i className="text-soft">{t("deleted")}</i>;

  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {lines.map((line) => (
          <li key={line.id} className="border-line bg-surface rounded-2xl border p-3 text-sm">
            <p className="font-semibold">{who(line.user)}</p>
            <p>
              {roles(line.fromRole)} → {roles(line.toRole)}
            </p>
            <p className="text-soft text-xs">
              {when(line)} · {t("by")}: {who(line.changedBy)}
            </p>
          </li>
        ))}
      </ul>
      <div className="border-line bg-raised hidden overflow-hidden rounded-2xl border md:block">
        <table className="w-full border-collapse">
          <thead className="bg-surface">
            <tr>
              <th scope="col" className={TH}>
                {t("date")}
              </th>
              <th scope="col" className={TH}>
                {t("person")}
              </th>
              <th scope="col" className={TH}>
                {t("before")}
              </th>
              <th scope="col" className={TH}>
                {t("after")}
              </th>
              <th scope="col" className={TH}>
                {t("by")}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <td className={`${TD} whitespace-nowrap`}>{when(line)}</td>
                <td className={TD}>{who(line.user)}</td>
                <td className={TD}>{roles(line.fromRole)}</td>
                <td className={TD}>{roles(line.toRole)}</td>
                <td className={TD}>{who(line.changedBy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
