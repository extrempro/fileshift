CREATE INDEX "finding_scan_path_idx" ON "finding" USING btree ("scan_id","source_id","path" collate "C");--> statement-breakpoint
CREATE INDEX "finding_scan_order_idx" ON "finding" USING btree ("scan_id",(case "severity" when 'blocker' then 0 when 'warning' then 1 else 2 end),"source_id","path" collate "C");--> statement-breakpoint
CREATE INDEX "folder_scan_pathc_idx" ON "folder" USING btree ("scan_id","source_id","path" collate "C");--> statement-breakpoint
CREATE INDEX "folder_scan_depth_idx" ON "folder" USING btree ("scan_id","depth");