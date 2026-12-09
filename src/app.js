const express = require("express");
const authRouter = require("./routes/auth.routes");
const bookingRoutes = require("./routes/booking.routes");
const artistRoutes = require("./routes/artist.routes");
const { rateLimit } = require('express-rate-limit');

const app = express();

// Define the rate limit rule
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 100,               // Limit each IP to 100 requests per window
  standardHeaders: 'draft-8', // Return rate limit info in the `RateLimit` header
  legacyHeaders: false,     // Disable the `X-RateLimit-*` headers
  message: 'Too many requests from this IP, please try again later.'
});

// Parse incoming JSON request bodies.
app.use(express.json());
app.use(limiter); // Apply the rate limiting middleware to all requests


// Health-check endpoint.
app.get("/health", function (req, res) {
  res.status(200).json({
    success: true,
    data: {
      status: "healthy",
    },
  });
});

app.use("/auth", authRouter);
app.use("/bookings", bookingRoutes);
app.use("/artists", artistRoutes);

module.exports = app;


// for i in {1..105}; do curl -i -s http://localhost:3000/artists/getArtist | grep -E "HTTP/|Retry-After|rate-limit"; sleep 0.1; done

