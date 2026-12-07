// Entry point. On cPanel the compiled file, dist/app.js, is the "Application startup file".
import { config } from './config';
import { createApp } from './createApp';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

createApp().listen(config.port, () => {
  console.log(`CodeKids API listening (${config.nodeEnv}, M-Pesa ${config.mpesa.env})`);
});
