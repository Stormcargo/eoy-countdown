import { render } from 'preact';
import { TrackerProvider } from './store';
import { App } from './App';
import './styles.css';

render(
  <TrackerProvider>
    <App />
  </TrackerProvider>,
  document.getElementById('app')!,
);
