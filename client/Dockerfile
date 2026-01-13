FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Exponer puerto de Vite
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host"]