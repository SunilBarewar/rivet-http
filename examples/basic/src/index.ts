import rivet from 'rivet';

const app = rivet();

app.get('/users', (req, res) => {
  console.log('req path', req.url);

  res.write('hello world from users route');
  res.end();
});

app.listen(8001, () => {
  console.log('Liseting on port ', 8001);
});
