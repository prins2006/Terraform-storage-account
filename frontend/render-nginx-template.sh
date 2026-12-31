#!/bin/sh
set -eu

envsubst '${CATALOG_SERVICE_URL} ${ORDERS_SERVICE_URL}' \
  < /etc/nginx/default.conf.template \
  > /etc/nginx/conf.d/default.conf
