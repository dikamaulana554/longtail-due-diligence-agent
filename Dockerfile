# Hugging Face Space (Docker SDK) — image Node.js 20, tanpa dependensi.
FROM node:20-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js ./
COPY public ./public
EXPOSE 7860
ENV PORT=7860
CMD ["node", "server.js"]
