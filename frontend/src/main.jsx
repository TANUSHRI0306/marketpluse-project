import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import './style.css';

function Home() {
  return (
    <main>
      <h1>MarketPulse</h1>
      <p>Your sales and marketing intelligence workspace is ready.</p>
      <Link to="/about">About this starter</Link>
    </main>
  );
}

function About() {
  return (
    <main>
      <h1>Project starter</h1>
      <p>This is the blank foundation for the MarketPulse application.</p>
      <Link to="/">Home</Link>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
