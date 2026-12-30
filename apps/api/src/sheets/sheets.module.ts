import { Module } from "@nestjs/common";
import { NoticesService } from "./notices.service.js";
import { SheetRequestsService } from "./sheet-requests.service.js";
import {
  AdminSheetRequestsController,
  NoticesController,
  WorkSheetController,
} from "./sheets.controller.js";

/** Peticiones de fichas y avisos (F-03, parte 1) y la cola de F-22. */
@Module({
  controllers: [WorkSheetController, NoticesController, AdminSheetRequestsController],
  providers: [SheetRequestsService, NoticesService],
})
export class SheetsModule {}
