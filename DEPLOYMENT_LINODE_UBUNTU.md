# Production Deployment Guide: Linode Ubuntu Linux & Windows 10 Dev

This guide anticipates and resolves the common build, environment, and package errors encountered when developing on **Windows 10 (VS Code)** and deploying to a **Linode Ubuntu Linux VPS**.

---

## 1. Top Causes of Previous "Missing Package" / Build Errors & Solutions

### Error Cause 1: `NODE_ENV=production` Skipping Build Dependencies
- **What happens:** Many Linux guides instruct setting `export NODE_ENV=production` before installing dependencies, or running `npm install --omit=dev`. However, the Angular 21 compiler (`@angular/cli`, `@angular/build`, `@angular/compiler-cli`, `typescript`) lives in `devDependencies`. When `NODE_ENV=production` is set, npm omits them, causing:
  ```bash
  sh: 1: ng: not found
  # or
  Cannot find module '@angular/build'
  ```
- **The Fix:** Always run `npm ci` (or `npm install`) *without* `--omit=dev` before building. Only build after all dependencies are installed.

### Error Cause 2: Copying `node_modules` from Windows to Ubuntu
- **What happens:** Windows 10 compiles platform-specific binaries (`@esbuild/win32-x64-msvc`, `@rollup/rollup-win32-x64-msvc`). If the `node_modules/` folder is uploaded from Windows to Linux via SCP or FTP, Node crashes on Ubuntu with `invalid ELF header` or `module not found`.
- **The Fix:** Never copy `node_modules` from Windows. Put `node_modules` in `.gitignore` and run `npm ci` directly on Ubuntu.

### Error Cause 3: Out of Memory (OOM) / Process "Killed" on Linode
- **What happens:** On 1GB or 2GB Linode instances (Nanode / Shared CPU plans), Angular 21 AOT compilation, SSR bundling, and PostCSS optimization can peak at ~1.5GB RAM. The Linux kernel OOM-killer silently terminates the process:
  ```bash
  Killed
  # or
  npm error code 137
  ```
- **The Fix:** Create a 2GB-4GB swap space on your Ubuntu Linode instance (instructions below).

### Error Cause 4: Outdated Node.js Version from Ubuntu `apt`
- **What happens:** Standard `sudo apt install nodejs` on Ubuntu often installs Node 18 or older. Angular 21 strictly requires **Node.js 20.17+ or 22+ LTS**.
- **The Fix:** Install the official NodeSource Node.js 22 LTS repository.

### Error Cause 5: Windows CRLF Line Endings in Shell Scripts
- **What happens:** Git on Windows converts LF to CRLF line endings. Shell scripts executed on Ubuntu fail with:
  ```bash
  /bin/bash^M: bad interpreter: No such file or directory
  ```
- **The Fix:** A `.gitattributes` file is now included in the root directory enforcing `eol=lf` across all environments.

### Error Cause 6: Dev Script Shell Expansion (`${DISABLE_HMR:...}`) Failing on Windows
- **What happens:** Bash parameter expansion syntax causes errors in Windows Command Prompt and PowerShell.
- **The Fix:** `package.json` scripts have been normalized using cross-platform syntax (`cross-env`).

---

## 2. Local Setup on Windows 10 (Visual Studio Code)

1. **Install Prerequisites**:
   - Install **Node.js 22 LTS** (or 20.17+) from [nodejs.org](https://nodejs.org).
   - Install **Git for Windows** from [git-scm.com](https://git-scm.com).
   - In VS Code, install the **Angular Language Service** and **ESLint** extensions.

2. **Clone & Install**:
   Open PowerShell or VS Code Integrated Terminal:
   ```powershell
   git clone <your-repo-url>
   cd <your-project-folder>

   # Ensure clean line endings
   git config core.autocrlf false

   # Install dependencies
   npm install
   ```

3. **Start Local Development Server**:
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

4. **Test Production Build Locally on Windows**:
   ```powershell
   npm run build:prod
   ```
   This ensures that bundle budgets, AOT compilation, and SSR templates compile with zero errors before pushing to Linode.

---

## 3. Ubuntu Linux Server Setup (Linode VPS)

Connect to your Linode VPS via SSH:
```bash
ssh root@<YOUR_LINODE_IP>
```

### Step 3.1: System Update & Core Packages
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget git build-essential ufw nginx
```

### Step 3.2: Enable Swap Space (Prevents OOM during build)
```bash
# Check if swap already exists
free -h

# If swap is 0B, allocate 4GB swapfile:
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile

# Make permanent across reboots:
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Step 3.3: Install Node.js 22 LTS via NodeSource
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# Verify versions:
node -v   # Should show v22.x.x
npm -v    # Should show v10.x.x or higher
```

### Step 3.4: Install Global PM2 (Production Process Manager)
```bash
sudo npm install -g pm2
```

---

## 4. Deploying the Application to Linode

### Step 4.1: Clone the Project
```bash
sudo mkdir -p /var/www/medevidence
sudo chown -R $USER:$USER /var/www/medevidence
git clone <YOUR_GIT_REPO_URL> /var/www/medevidence
cd /var/www/medevidence
```

### Step 4.2: Configure Environment Variables
```bash
cp .env.example .env
nano .env
```
Fill in your production values:
```env
NODE_ENV=production
PORT=3000
GEMINI_API_KEY="YOUR_API_KEY"
OPENFDA_API_KEY="qtUlQb1BFGc4GepRZZLlyd8re29SFjp4QaJr4oix"
```
Save and exit (`Ctrl+O`, `Enter`, `Ctrl+X`).

### Step 4.3: Install Dependencies & Build
```bash
# Clean install exactly matching package-lock.json (includes devDependencies for build)
npm ci

# Compile Angular SSR application for production
npm run build:prod
```
The compiled output will be generated in:
- `dist/app/browser/` (static HTML, JS, CSS, assets)
- `dist/app/server/` (server.mjs Node Express SSR runner)

### Step 4.4: Start the Application with PM2
Using the preconfigured `ecosystem.config.cjs`:
```bash
# Start cluster
pm2 start ecosystem.config.cjs

# Save PM2 state and enable autostart on system boot
pm2 save
pm2 startup
# (Run the sudo env PATH=... command printed by pm2 startup if prompted)
```

Check status:
```bash
pm2 status
pm2 logs medevidence-ssr --lines 50
```

---

## 5. Configure Nginx Reverse Proxy & SSL (HTTPS)

### Step 5.1: Copy Nginx Configuration
```bash
sudo cp /var/www/medevidence/nginx.medevidence.conf /etc/nginx/sites-available/medevidence
sudo nano /etc/nginx/sites-available/medevidence
```
Update `server_name your-domain.com;` with your domain or Linode IP.

Enable the site and test configuration:
```bash
sudo ln -sf /etc/nginx/sites-available/medevidence /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

### Step 5.2: Configure Firewall
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

### Step 5.3: Free SSL Certificate (Let's Encrypt / Certbot)
If you have pointed a domain to your Linode IP:
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

---

## 6. Zero-Downtime Update Workflow (Future Deployments)

When you make changes in VS Code on Windows 10 and push to git:

```bash
# On your Linode server:
cd /var/www/medevidence
git pull
npm ci
npm run build:prod
pm2 reload medevidence-ssr
```

---

## 7. Alternative: Local Windows Build & Deploy (For 1GB VPS)

If your Linode server has limited CPU or RAM and you prefer not to build on the server:

1. On Windows 10:
   ```powershell
   npm run build:prod
   ```
2. Upload the `dist/`, `package.json`, `package-lock.json`, and `ecosystem.config.cjs` files to Linode:
   ```powershell
   scp -r dist package.json package-lock.json ecosystem.config.cjs root@<YOUR_LINODE_IP>:/var/www/medevidence/
   ```
3. On Linode:
   ```bash
   cd /var/www/medevidence
   npm ci --omit=dev
   pm2 restart medevidence-ssr
   ```
This requires zero compiler tools on the server and runs with minimal memory footprint.

---

## 8. Production Docker & Docker Compose Deployment (Recommended)

Containerization eliminates all host-level dependency mismatches between Windows 10 development and Linode Ubuntu production.

### Step 8.1: Install Docker on Linode (Ubuntu)
```bash
# Install official Docker Engine & Docker Compose plugin
sudo apt update
sudo apt install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Allow current user to run docker without sudo
sudo usermod -aG docker $USER
newgrp docker
```

### Step 8.2: Start with Docker Compose
```bash
cd /var/www/medevidence

# Ensure .env is present with your credentials
cp .env.example .env
nano .env

# Build and start container in detached mode
docker compose up -d --build

# Verify container status and health check
docker compose ps
docker compose logs -f
```

### Step 8.3: Future Updates with Docker Compose
```bash
git pull
docker compose up -d --build
docker image prune -f
```

