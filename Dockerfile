# Multi-stage Dockerfile for NestJS production deployment

# 1) Builder stage
FROM node:20-alpine AS builder

# Set working directory
WORKDIR /app

# Install build dependencies
RUN apk add --no-cache python3 make g++

# Copy package manifests first for better layer caching
COPY package*.json ./

# Install all dependencies (including dev) for building
RUN npm ci

# Copy the rest of the source code
COPY . .

# Build the NestJS project (outputs to dist/)
RUN npm run build

# 2) Runtime stage
FROM node:20-alpine AS runner

WORKDIR /app

# Create node user for better security
RUN addgroup -S nodejs && adduser -S nodejs -G nodejs

# Copy only what is needed to run the app
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/dist ./dist

# Install only production dependencies
RUN npm ci --omit=dev

# Environment variables
ENV NODE_ENV=production \
    PORT=3000

# Expose application port
EXPOSE 3000

# Use non-root user
USER nodejs

# Start the application
CMD ["node", "dist/main.js"]
