import { render } from 'preact';
import { App } from './ui/App';
import './styles.css';

// the Mac window draws its close, minimise and zoom buttons over the top left of the page
if (location.protocol === 'anatomylab:') document.documentElement.classList.add('mac-window');

render(<App />, document.getElementById('app')!);
