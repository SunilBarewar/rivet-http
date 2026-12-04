import rivet from 'rivet';

const app = rivet();

app.listen(8001, () => {
  console.log('Liseting on port ', 8001);
});
