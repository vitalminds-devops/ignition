\getenv app_password POSTGRES_APP_PASSWORD
-- Applied migrations grant object privileges to this role by name.
CREATE ROLE vms_app NOLOGIN;
CREATE ROLE ignition_app WITH LOGIN INHERIT PASSWORD :'app_password' IN ROLE vms_app;
