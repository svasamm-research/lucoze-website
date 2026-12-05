FROM node:22-slim AS build

# Environment-specific URLs — set via --build-arg per environment
# UAT:  PUBLIC_BILLING_API_URL=https://admin-uat.lucoze.com
# Prod: PUBLIC_BILLING_API_URL=https://admin.lucoze.com
ARG PUBLIC_BILLING_API_URL=""
ENV PUBLIC_BILLING_API_URL=${PUBLIC_BILLING_API_URL}

# Admin API base for the signup → provisioning flow. MUST be set at build
# time (Astro inlines PUBLIC_* into the static bundle); unset = the signup
# form stays in pre-launch mode and never submits.
# UAT:  PUBLIC_ADMIN_API_URL=https://admin-uat.lucoze.com
# Prod: PUBLIC_ADMIN_API_URL=https://admin.lucoze.com
ARG PUBLIC_ADMIN_API_URL=""
ENV PUBLIC_ADMIN_API_URL=${PUBLIC_ADMIN_API_URL}

# The lucoze-lead-form Lambda's Function URL — where the lead form and signup
# post since 27 Sep 2026, when Frappe's admin.lucoze.com was retired.
ARG PUBLIC_LEAD_URL=""
ENV PUBLIC_LEAD_URL=${PUBLIC_LEAD_URL}

# Plausible domain. Empty on UAT (skips Plausible loading entirely) so UAT traffic
# does not pollute production analytics. Set to "lucoze.com" for production builds.
ARG PUBLIC_PLAUSIBLE_DOMAIN=""
ENV PUBLIC_PLAUSIBLE_DOMAIN=${PUBLIC_PLAUSIBLE_DOMAIN}

# GA4 measurement ID. Like the vars above this MUST be a BUILD ARG — Astro inlines
# PUBLIC_* into the static bundle, so setting it only as a runtime env leaves the
# gtag block unrendered and GA reports "no data collected". Empty on UAT/local so
# they stay out of the production property.
# Prod: PUBLIC_GA_ID=G-8PKQ5SH09G
ARG PUBLIC_GA_ID=""
ENV PUBLIC_GA_ID=${PUBLIC_GA_ID}

# Listmonk base URL for the newsletter subscribe form. Empty = SubscribeForm
# renders nothing (gated off) until Listmonk is deployed and this is deliberately set.
# Prod: PUBLIC_MARKETING_URL=https://marketing.lucoze.com
ARG PUBLIC_MARKETING_URL=""
ENV PUBLIC_MARKETING_URL=${PUBLIC_MARKETING_URL}

# Listmonk list UUID the subscribe form posts to. Empty = same gated-off behaviour
# as PUBLIC_MARKETING_URL above (both are required together).
ARG PUBLIC_NEWSLETTER_LIST_UUID=""
ENV PUBLIC_NEWSLETTER_LIST_UUID=${PUBLIC_NEWSLETTER_LIST_UUID}

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# nginx 1.30 stable (18 Nov 2026): 1.27 was on Alpine 3.21.3, and Trivy found 70 HIGH/CRITICAL in it.
# apk upgrade takes Alpine's security fixes the base image has not caught up with yet.
FROM nginx:1.30-alpine AS runtime
# APK_REFRESH changes on every release run (the run id), so this step can never come from the build
# cache (5 Dec 2026): uat-v4.28.0 stopped at the image scan with 7 HIGH busybox/openssl holes that had
# fixes, because a cached apk upgrade from before those fixes was reused.
ARG APK_REFRESH=local
RUN echo "apk refresh ${APK_REFRESH}" && apk upgrade --no-cache && rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# Nginx alpine runs as nginx user by default on port 80
# For non-root, we adjust ownership and run on unprivileged port
RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chown -R nginx:nginx /var/cache/nginx && \
    chown -R nginx:nginx /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown nginx:nginx /var/run/nginx.pid
USER nginx

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:80/ || exit 1

# NOTE: Use --read-only flag in docker-compose for additional security
CMD ["nginx", "-g", "daemon off;"]
