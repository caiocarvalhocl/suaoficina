# Build stage
FROM node:20-alpine AS build
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM nginxinc/nginx-unprivileged:alpine
COPY --from=build /app/dist/suaoficina-frontend/browser /usr/share/nginx/html

# Copy custom nginx config
COPY nginx.conf /etc/nginx/templates/default.conf.template

ENV API_UPSTREAM=http://host.docker.internal:8080

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
