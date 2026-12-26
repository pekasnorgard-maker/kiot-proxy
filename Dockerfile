FROM node:20-alpine
WORKDIR /app
COPY package.json server.js ./
COPY config ./config
COPY models ./models
COPY controllers ./controllers
COPY routes ./routes
COPY views ./views
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
