import rivet from 'rivet';

const app = rivet();

app.get('/users', (req, res) => {
  res.write(
    JSON.stringify({
      message: 'Fetched users!',
    }),
  );
  res.end();
});

app.post('/users', (req, res) => {
  res.write(
    JSON.stringify({
      message: 'Created user record!',
    }),
  );

  res.end();
});

app.patch('/users', (req, res) => {
  res.write(
    JSON.stringify({
      message: 'Patched user details',
    }),
  );

  res.end();
});

app.put('/users', (req, res) => {
  res.write(
    JSON.stringify({
      message: 'Put user details',
    }),
  );

  res.end();
});

app.delete('/users', (req, res) => {
  res.write(
    JSON.stringify({
      message: 'Deleted user record',
    }),
  );

  res.end();
});

app.listen(8001, () => {
  console.log('Liseting on port ', 8001);
});
