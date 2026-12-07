import { join } from 'node:path';
import rivet from 'rivet';
import { adminRouter } from './routes/admin.ts';

const app = rivet();

app.addMiddleware(async (req, res, next) => {
  console.log('Middlerware executed');

  next();
});

app.get('/', (req, res, next) => {
  res.sendFile(join(import.meta.dirname, 'views', 'index.html'), next);
});

app.get('/users', (req, res) => {
  res.json({
    message: 'Fetched users!',
  });
});

app.post('/users', () => {
  throw new Error('Failed to create user');
});

app.patch('/users', (req, res) => {
  res.json({
    message: 'Patched user details',
  });
});

app.put('/users', (req, res) => {
  res.json({
    message: 'Put user details',
  });
});

app.delete('/users', (req, res) => {
  res.json({
    message: 'Deleted user record',
  });
});

app.addRouter('/admin', adminRouter);

app.addErrorHandler((err, req, res) => {
  res.status(500).json({
    message: 'Error thrown by custom error handler',
  });
});

app.listen(8001, () => {
  console.log('Liseting on port ', 8001);
});
