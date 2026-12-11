/**
 * PM2 Process Manager Configuration for Ubuntu Linux (Linode)
 *
 * Usage:
 *   npm install -g pm2
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 *   pm2 startup
 */
module.exports = {
  apps: [
    {
      name: 'prescription-screen-ssr',
      script: 'dist/pharmacogenomic-safety-engine/server/server.mjs',
      instances: 'max', // or 1 for small VPS (e.g. 1GB Nanode)
      exec_mode: 'cluster',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
  ],
};
