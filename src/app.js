const express = require("express");

const app = express();

app.use(express.json());

app.get("/", (req, res) => {
    res.send("Welcome to Qaryati API!");
});

app.get("/api/v1/villages", (req, res) => {
    res.json([
        {
            id: 1,
            name: "Qalqilya",
            country: "Palestine"
        },
        {
            id: 2,
            name: "Nablus",
            country: "Palestine"
        }
    ]);
});

const PORT = 3000;

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});