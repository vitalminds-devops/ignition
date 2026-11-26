\getenv app_password POSTGRES_APP_PASSWORD
CREATE ROLE vms_app WITH LOGIN PASSWORD :'app_password';
