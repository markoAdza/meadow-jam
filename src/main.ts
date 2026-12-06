import '@fontsource/grandstander/latin-600.css';
import '@fontsource/grandstander/latin-700.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './styles/main.css';
import { App } from './app';

// Canvas text needs the fonts loaded before its first draw.
void Promise.all([document.fonts.load('700 24px Grandstander'), document.fonts.load('700 16px Nunito')]).finally(() => {
  new App().start();
});
