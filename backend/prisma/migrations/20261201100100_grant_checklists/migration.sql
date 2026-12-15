-- The API role files checklists and their tools; completing and correcting them updates rows (T-4.3).
GRANT SELECT, INSERT, UPDATE ON checklists TO vms_app;
GRANT SELECT, INSERT ON checklist_tools TO vms_app;
