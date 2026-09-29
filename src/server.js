import express from 'express';

const app = express();

const port = process.env.PORT || 5000;

app.get('/', (req, res) => {
  return res.status(200).send({
    message: 'Hello World!',
  });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log('Listening on ' + port);
  });
}

export default app;