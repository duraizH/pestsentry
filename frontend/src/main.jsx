import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import ToastLayer from './components/ToastLayer';
import './styles.css';
import App from './App';
import { store } from './lib/store';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
        <ToastLayer />
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
