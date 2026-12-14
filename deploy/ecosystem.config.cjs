module.exports = {
  apps: [{
    name: "loadify",
    script: "/home/azureuser/Loadify/worker.js",
    cwd: "/home/azureuser/Loadify",
    instances: 1,
    exec_mode: "fork",
    autorestart: true,
    restart_delay: 5000,
    max_restarts: 20,
    min_uptime: "10s",
    kill_timeout: 180000,
    listen_timeout: 10000,
    time: true,
    max_memory_restart: "3G",
    env: {
      NODE_ENV: "production",
      LOADIFY_STATE_DIR: "/home/azureuser/.local/state/loadify",
      PATH: "/home/azureuser/.nvm/versions/node/v26.15.0/bin:/home/azureuser/.local/bin:/usr/local/bin:/usr/bin:/bin"
    }
  }]
};
