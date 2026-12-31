FROM node:20-bookworm-slim AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runner
RUN apk add --no-cache ca-certificates gettext
COPY nginx.conf.template /etc/nginx/default.conf.template
COPY render-nginx-template.sh /docker-entrypoint.d/40-render-nginx-template.sh
RUN chmod +x /docker-entrypoint.d/40-render-nginx-template.sh
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
