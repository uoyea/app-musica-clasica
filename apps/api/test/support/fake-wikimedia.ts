import { CatalogHttpError } from "../../src/catalog/polite-http.js";
import type {
  WikidataEntity,
  WikimediaApi,
  WikipediaArticle,
  WikipediaLanguage,
} from "../../src/sources/wikimedia-client.js";

/** Wikipedia y Wikidata falsas, en memoria. Cuentan las llamadas y pueden caerse. */
export class FakeWikimedia implements WikimediaApi {
  entities = new Map<string, WikidataEntity>();
  articles = new Map<string, WikipediaArticle>();
  search = new Map<
    string,
    { title: string; wikibaseItem: string | null; disambiguation: boolean }[]
  >();
  calls = 0;
  down = false;
  /** Para probar peticiones simultáneas: cada respuesta tarda un poco. */
  delayMs = 0;

  async #call(): Promise<void> {
    this.calls++;
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.down) throw new CatalogHttpError("es.wikipedia.org respondió 503", 503);
  }

  async getEntities(ids: readonly string[]) {
    await this.#call();
    return new Map(
      ids.flatMap((id) => (this.entities.has(id) ? [[id, this.entities.get(id)!]] : [])),
    );
  }

  async getArticle(language: WikipediaLanguage, title: string) {
    await this.#call();
    return this.articles.get(`${language}:${title}`) ?? null;
  }

  async searchArticles(query: string) {
    await this.#call();
    return this.search.get(query) ?? [];
  }

  /** Un artículo con su entidad, en el idioma indicado. */
  addArticle(
    language: WikipediaLanguage,
    title: string,
    entity: string,
    text: string,
    revision = "100",
  ) {
    this.articles.set(`${language}:${title}`, {
      language,
      title,
      url: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
      revisionId: revision,
      wikibaseItem: entity,
      disambiguation: false,
      text,
    });
  }

  addEntity(entity: Partial<WikidataEntity> & { id: string }) {
    this.entities.set(entity.id, {
      labelEn: null,
      sitelinks: {},
      composers: [],
      codes: new Map(),
      ...entity,
    });
  }
}
