# Universal container image — works on Koyeb, Back4app, Render, Railway, Fly, etc.
FROM node:20-alpine
WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm install --omit=dev

# App source
COPY . .

ENV NODE_ENV=production
# The app reads process.env.PORT; hosts inject their own. 3000 is the local default.
EXPOSE 3000
CMD ["npm", "start"]
