FROM ubuntu:22.04

# Prevent interactive prompts during apt install
ENV DEBIAN_FRONTEND=noninteractive

# Install FreeCAD, Node.js, and dependencies
# We use the default Ubuntu repositories for FreeCAD (stable version)
RUN apt-get update && apt-get install -y \
    curl \
    gnupg \
    freecad \
    freecad-python3 \
    xvfb \
    && curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy package configuration first for better caching
COPY package*.json ./
RUN npm install

# Copy the rest of the application
COPY . .

# Create temp directory for generation artifacts
RUN mkdir -p temp && chmod 777 temp

# Set environment variables
ENV PORT=3000
ENV FREECAD_BIN=/usr/bin/FreeCADCmd

# Expose the port
EXPOSE 3000

# Start the server
CMD ["node", "server.js"]
