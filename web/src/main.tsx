import { render } from 'preact';
import { App } from './App';
import './styles.css';
import { startTheme } from './theme';

startTheme();

render(<App />, document.getElementById('app')!);
