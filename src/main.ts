import './styles/app.css';
import { createShell } from './app/shell';
import { registerOfflineCache } from './pwa/register';

const root = document.getElementById('app');
if (!root) throw new Error('#app fehlt in index.html');

const shell = createShell(root);
const offline = registerOfflineCache((state) => shell.setOfflineState(state));
shell.onUpdateRequested(() => offline.applyUpdate());
