module.exports = {
  apps: [{
    name: "loadify",
    script: "./worker.js",
    cwd: __dirname,
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: "700M",
    restart_delay: 3000,
    time: true,
    env: {
      NODE_ENV: "production"
    }
  }]
};
