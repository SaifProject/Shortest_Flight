FROM node:22-bookworm-slim

WORKDIR /app

# Install the C++ compiler and Make so the original C++ routing backend can be built.
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential make \
    && rm -rf /var/lib/apt/lists/*

# Install Node dependencies, including tsx which runs the TypeScript gateway.
COPY package.json ./
RUN npm install --include=dev

COPY . .

# Compile the C++ HTTP server used by the website.
RUN make web

ENV NODE_ENV=production
EXPOSE 10000

CMD ["npm", "start"]
