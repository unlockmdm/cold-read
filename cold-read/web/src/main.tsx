import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: its double mount would start the music and sensors twice in dev.
createRoot(document.getElementById('root')!).render(<App />);
