// Must be imported first to initialize OpenTelemetry before other modules
import './tracer';

import express, { Request, Response, NextFunction } from 'express';
import { metrics, trace } from '@opentelemetry/api';

const app = express();
const PORT = parseInt(process.env.PORT || '8080', 10);

// Create OpenTelemetry meter for custom metrics
const meter = metrics.getMeter('observekit-sample-app', '1.0.0');

// RED metrics instruments
const httpRequestCounter = meter.createCounter('http_requests_total', {
  description: 'Total number of HTTP requests',
});

const httpRequestDuration = meter.createHistogram('http_request_duration_seconds', {
  description: 'HTTP request duration in seconds',
  unit: 's',
  advice: {
    explicitBucketBoundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  },
});

const httpErrorCounter = meter.createCounter('http_errors_total', {
  description: 'Total number of HTTP errors (5xx)',
});

// Middleware to record metrics for all requests
app.use((req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  const tracer = trace.getTracer('observekit-sample-app');

  res.on('finish', () => {
    const durationSeconds = (Date.now() - startTime) / 1000;
    const labels = {
      method: req.method,
      route: req.path,
      status_code: String(res.statusCode),
    };

    httpRequestCounter.add(1, labels);
    httpRequestDuration.record(durationSeconds, labels);

    if (res.statusCode >= 500) {
      httpErrorCounter.add(1, labels);
    }

    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : 'info',
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration_ms: Math.round(durationSeconds * 1000),
    }));
  });

  next();
});

// GET / - always returns OK
app.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'observekit-sample-app',
    timestamp: new Date().toISOString(),
  });
});

// GET /work - random latency between 10-500ms
app.get('/work', async (_req: Request, res: Response) => {
  const tracer = trace.getTracer('observekit-sample-app');
  const span = tracer.startSpan('work-operation');

  try {
    const latencyMs = Math.floor(Math.random() * 490) + 10;
    await new Promise(resolve => setTimeout(resolve, latencyMs));

    span.setAttribute('work.duration_ms', latencyMs);
    span.setStatus({ code: 1 }); // OK

    res.json({
      status: 'completed',
      latency_ms: latencyMs,
      timestamp: new Date().toISOString(),
    });
  } finally {
    span.end();
  }
});

// GET /error - always returns 500
app.get('/error', (_req: Request, res: Response) => {
  const tracer = trace.getTracer('observekit-sample-app');
  const span = tracer.startSpan('error-operation');

  try {
    span.recordException(new Error('Synthetic error for testing'));
    span.setStatus({ code: 2, message: 'Synthetic error' }); // ERROR

    res.status(500).json({
      status: 'error',
      message: 'Synthetic error for testing alert rules',
      timestamp: new Date().toISOString(),
    });
  } finally {
    span.end();
  }
});

// Health check endpoint
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'healthy' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: `ObserveKit sample app listening on port ${PORT}`,
  }));
});

export default app;
