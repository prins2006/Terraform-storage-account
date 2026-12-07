#!/bin/bash
set -euo pipefail

APP_DB="${POSTGRES_DB:-cloudvault}"
APP_USER="${APP_DB_USER:-app_user}"
APP_PASS="${APP_DB_PASSWORD:-app_secret_password}"
IAM_USER="${IAM_DB_USER:-iam_demo_user}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$APP_DB" <<-EOSQL
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'cloudvault_admin') THEN
      CREATE ROLE cloudvault_admin NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${APP_USER}') THEN
      CREATE ROLE "${APP_USER}" WITH LOGIN PASSWORD '${APP_PASS}';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${IAM_USER}') THEN
      CREATE ROLE "${IAM_USER}" WITH LOGIN;
    END IF;
  END
  \$\$;

  GRANT cloudvault_admin TO "${APP_USER}", "${IAM_USER}";
  ALTER ROLE "${APP_USER}" SET ROLE cloudvault_admin;
  ALTER ROLE "${IAM_USER}" SET ROLE cloudvault_admin;

  GRANT ALL PRIVILEGES ON DATABASE "${APP_DB}" TO cloudvault_admin, "${APP_USER}", "${IAM_USER}";
  ALTER SCHEMA public OWNER TO cloudvault_admin;
  GRANT ALL ON SCHEMA public TO cloudvault_admin, "${APP_USER}", "${IAM_USER}";
  ALTER DEFAULT PRIVILEGES FOR ROLE cloudvault_admin IN SCHEMA public GRANT ALL ON TABLES TO "${APP_USER}", "${IAM_USER}";
  ALTER DEFAULT PRIVILEGES FOR ROLE cloudvault_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO "${APP_USER}", "${IAM_USER}";
EOSQL

# Configure pg_hba.conf so:
# - iam_demo_user simulates an RDS IAM-authenticated role locally (after backend mints a real AWS RDS SigV4 token)
# - app_user and all other users require scram-sha-256 password authentication
cat > "$PGDATA/pg_hba.conf" <<EOF
local   all             all                                     trust
host    ${APP_DB}       ${IAM_USER}     0.0.0.0/0               trust
host    ${APP_DB}       ${IAM_USER}     ::/0                    trust
host    all             all             0.0.0.0/0               scram-sha-256
host    all             all             ::/0                    scram-sha-256
EOF
