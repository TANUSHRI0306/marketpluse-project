import 'dotenv/config';
import cors from 'cors';
import express from 'express';

const app = express();
const port = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'MarketPulse API' });
});

app.listen(port, () => {
  console.log(`MarketPulse API is listening on http://localhost:${port}`);
});
