const express = require("express");
const path = require("path");

const app = express();
const PORT = 3000;
const HOST = "0.0.0.0";

app.use(express.static(__dirname));

app.use((_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`Math & Physics Interactive Lab running at http://${HOST}:${PORT}`);
});
