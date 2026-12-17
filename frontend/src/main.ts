import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent)
  .then(() => {
    if ('serviceWorker' in navigator && !isDevMode()) {
      void navigator.serviceWorker.register('service-worker.js')
        .catch((error: unknown) => console.error('VoiceCast service worker registration failed.', error));
    }
  })
  .catch((error: unknown) => console.error(error));
