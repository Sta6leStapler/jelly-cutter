import './styles.css';
import { GameApp } from './app';

const root = document.getElementById('app');
if (root) {
  new GameApp(root);
}
