const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

dotenv.config();
const stripe = require("stripe")(process.env.PAYMENT_GATEWAY_KEY);

const admin = require("firebase-admin");
const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// const serviceAccount = require("./bengal-voyage-firebase-admin.json");

const decoded = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString(
  "utf8"
);
const serviceAccount = JSON.parse(decoded);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.m04mdui.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
    // Send a ping to confirm a successful connection
    //*****************start*****************//
    const db = client.db("BengalVoyageDB");

    const userCollections = db.collection("users");
    const packageCollection = db.collection("packages");
    const guideCollection = db.collection("tour-guides");
    const bookingCollection = db.collection("bookings");
    const paymentCollections = db.collection("payments");
    const storiesCollection = db.collection("stories");

    // **Token**//
    const verifyFBToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ message: "unauthorized Access" });
      }
      const token = authHeader.split(" ")[1];
      if (!token) {
        return res.status(401).send({ message: "unauthorized Access" });
      }

      try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.decoded = decoded;
        next();
      } catch (error) {
        return res.status(403).send({ message: "Forbidden Access" });
      }
    };
    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const user = await userCollections.findOne({ email });

      if (user?.role !== "admin") {
        return res
          .status(403)
          .send({ success: false, message: "Access denied: Admin only" });
      }
      next();
    };

    //*******users*** ==> Start*****//

    //  verifyFBToken, use
    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExist = await userCollections.findOne({ email });
      if (userExist) {
        return res
          .status(200)
          .send({ message: "user already exist ", insertedId: false });
      }

      const user = req.body;
      const result = await userCollections.insertOne(user);
      res.send(result);
    });

    // get all users verifyFBToken,
    app.get("/users", async (req, res) => {
      const users = await userCollections.find().toArray();
      res.send(users);
    });

    // ✅ GET: Get user profile by email (with token verification if needed) verifyFBToken,
    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;

      try {
        const user = await userCollections.findOne({ email });
        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }
        res.send(user);
      } catch (error) {
        console.error("Error fetching user:", error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // get data according to role  this is for dashboard verifyFBToken,
    // app.get("/users/:email/role",  async (req, res) => {
    //   try {
    //     const email = req.params.email;
    //        console.log('users/:email/role decode 222', req.decoded.email);
    //        console.log('users/:email/role params 222', req.params.email);

    //     if (!email) {
    //       return res.status(400).send({ message: " email is  required" });
    //     }

    //     const user = await userCollections.findOne({ email });
    //     if (!user) {
    //       return res.status(404).send({ message: "user not found" });
    //     }

    //     res.send({ role: user.role || "tourist" });
    //   } catch (error) {
    //     console.error("Error getting user role:", error);
    //     res.status(500).send({ message: "Failed to fetch role" });
    //   }
    // });
    // user update verifyFBToken,
    app.patch("/users/:email", async (req, res) => {
      const email = req.params.email;

      const updateDoc = {
        $set: {
          name: req.body.name,
          image: req.body.image,
        },
      };
      const result = await userCollections.updateOne({ email }, updateDoc);
      res.send(result);
    });

    // ******** get tour-guide for package details page
    app.get("/tour-guide", async (req, res) => {
      try {
        const guide = await userCollections
          .find({ role: "tour-guide" })
          .sort({ created_at: -1 })
          .toArray();
        res.send(guide);
      } catch (error) {
        console.log("failed to load approved riders ", error);
        res.status(500).send({ message: "Failed to load approved Riders" });
      }
    });

    //*********Package Post Method **==> Start*****// verifyFBToken,
    app.post("/packages", verifyFBToken, async (req, res) => {
      try {
        const packageData = req.body;
        const result = await packageCollection.insertOne(packageData);
        res.send(result);
      } catch (err) {
        console.error("Failed to insert package:", err);
        res.status(500).send({ message: "Failed to save package" });
      }
    });
    // all get verifyFBToken,
    app.get("/packages", async (req, res) => {
      try {
        const allPackages = await packageCollection.find().toArray();
        res.send(allPackages);
      } catch (err) {
        console.error("Failed to fetch packages:", err);
        res.status(500).send({ message: "Failed to fetch" });
      }
    });

    // Get random packages
    app.get("/packages/random", async (req, res) => {
      const count = parseInt(req.query.count) || 3;
      const result = await packageCollection
        .aggregate([{ $sample: { size: count } }])
        .toArray();
      res.send(result);
    });
    // single package get by id verifyFBToken,
    app.get("/packages/:id", async (req, res) => {
      try {
        const id = req.params.id;

        const package = await packageCollection.findOne({
          _id: new ObjectId(id),
        });

        // Alternative if you're using string IDs:
        // const package = await packageCollection.findOne({ _id: id });

        if (!package) {
          return res.status(404).send({ message: "Package not found" });
        }

        res.send(package);
      } catch (error) {
        console.error("Error fetching package:", error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // ***********tour-Guides**==>Start******//
    // post request as a tour-Guides verifyFBToken,
    app.post("/tour-guides-applications", verifyFBToken, async (req, res) => {
      try {
        const { applicationTitle, motivation, cvLink } = req.body;
        const email = req.decoded.email;

        // Check if there's already a pending application from this user
        const existingApp = await guideCollection.findOne({
          applicantEmail: email,
          status: "pending",
        });

        if (existingApp) {
          return res.status(400).send({
            success: false,
            message: "You already have a pending application!",
          });
        }

        // Fetch user info for enrichment
        const user = await userCollections.findOne({ email });

        const newApplication = {
          applicantEmail: email,
          role: user?.role,
          applicantName: user?.name || email,
          applicantImage: user?.image || null,
          applicationTitle,
          motivation,
          cvLink,
          status: "pending",
          appliedAt: new Date(),
          reviewedAt: null,
          reviewedBy: null,
          feedback: null,
        };

        const result = await guideCollection.insertOne(newApplication);

        res.status(201).send({
          success: true,
          message: "Application submitted successfully!",
          applicationId: result.insertedId,
        });
      } catch (error) {
        console.error("Error while submitting tour guide application:", error);
        res.status(500).send({
          success: false,
          message: "Failed to submit the application.",
          error: error.message,
        });
      }
    });

    // only user can see there data verifyFBToken,
    app.get("/tour-guides-applications", verifyFBToken, async (req, res) => {
      try {
        const email = req.decoded.email;

        if (!email) {
          return res.status(400).send({
            success: false,
            message: "Email is required in query parameters", // ✅ fixed message
          });
        }

        const applications = await guideCollection
          .find({ applicantEmail: email })
          .sort({ appliedAt: -1 })
          .toArray();

        res.send({
          success: true,
          data: applications,
        });
      } catch (error) {
        console.error("Error loading guide applications:", error);
        res.status(500).send({
          success: false,
          message: "Failed to load the application",
        });
      }
    });

    // and only user can delete the data
    app.delete(
      "/tour-guides-applications/:id",
      verifyFBToken,
      async (req, res) => {
        try {
          const id = req.params.id;

          // Validate the ID format
          if (!ObjectId.isValid(id)) {
            return res
              .status(400)
              .send({ success: false, message: "Invalid application ID" });
          }

          const result = await guideCollection.deleteOne({
            _id: new ObjectId(id),
          });

          if (result.deletedCount === 1) {
            res.send({
              success: true,
              message: "Application deleted successfully",
            });
          } else {
            res.status(404).send({
              success: false,
              message: "Application not found",
            });
          }
        } catch (error) {
          res.status(500).send({
            success: false,
            message: "Failed to delete application",
            error: error.message,
          });
        }
      }
    );

    // get all data   verifyFBToken, verifyAdmin,
    app.get(
      "/admin/tour-guides-applications",
      verifyFBToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const applications = await guideCollection
            .find({})
            .sort({ appliedAt: -1 })
            .toArray();

          res.send({
            success: true,
            data: applications,
          });
        } catch (error) {
          console.error("Error fetching all tour guide applications:", error);
          res.status(500).send({
            success: false,
            message: "Failed to load applications",
          });
        }
      }
    );

    // path accept as  verifyFBToken, verifyAdmin,
    app.patch(
      "/admin/tour-guides-applications/accept/:id",
      async (req, res) => {
        try {
          const id = req.params.id;

          const application = await guideCollection.findOne({
            _id: new ObjectId(id),
          });

          if (!application) {
            return res
              .status(404)
              .send({ success: false, message: "Application not found" });
          }

          const email = application.applicantEmail;

          const userRoleUpdate = await userCollections.updateOne(
            { email },
            { $set: { role: "tour-guide" } }
          );

          const deleteApplication = await guideCollection.deleteOne({
            _id: new ObjectId(id),
          });

          res.send({
            success: true,
            message: "User promoted to Tour Guide and application deleted",
            updatedCount: userRoleUpdate.modifiedCount,
            deleted: deleteApplication.deletedCount,
          });
        } catch (error) {
          res.status(500).send({
            success: false,
            message: "Failed to accept application",
            error: error.message,
          });
        }
      }
    );

    // admin rejectde verifyFBToken, verifyAdmin,
    app.delete(
      "/admin/tour-guides-applications/reject/:id",
      async (req, res) => {
        try {
          const id = req.params.id;

          if (!ObjectId.isValid(id)) {
            return res.status(400).send({
              success: false,
              message: "Invalid application ID",
            });
          }

          const result = await guideCollection.deleteOne({
            _id: new ObjectId(id),
          });

          if (result.deletedCount === 1) {
            res.send({
              success: true,
              message: "Application rejected and deleted",
            });
          } else {
            res.status(404).send({
              success: false,
              message: "Application not found",
            });
          }
        } catch (error) {
          res.status(500).send({
            success: false,
            message: "Failed to reject application",
            error: error.message,
          });
        }
      }
    );

    // ✅ Get random 6 users where role === "tour-guide" verifyFBToken,
    app.get("/users-random", async (req, res) => {
      const count = parseInt(req.query.count) || 6;

      try {
        const result = await userCollections
          .aggregate([
            { $match: { role: "tour-guide" } },
            { $sample: { size: count } },
          ])
          .toArray();

        res.send(result);
      } catch (err) {
        console.error("Failed to fetch random tour guides:", err);
        res.status(500).send({ message: "Internal Server Error" });
      }
    });
    /////*******bookings */

    // POST: Create a new booking (protected route) use verifytoken
    app.post("/bookings", verifyFBToken, async (req, res) => {
      try {
        const bookingData = req.body;
        const userEmail = req.decoded.email;

        // Validate required fields
        if (
          !bookingData.packageId ||
          !bookingData.tourDate ||
          !bookingData.tourGuide
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Missing required fields: packageId, tourDate, and tourGuide are required",
          });
        }

        // Add user reference and timestamps
        const newBooking = {
          ...bookingData,
          touristEmail: userEmail,
          payment_status: "unpaid",
          status: "pending",
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        // Insert the booking
        const result = await bookingCollection.insertOne(newBooking);

        res.status(201).json({
          success: true,
          message: "Booking created successfully",
          bookingId: result.insertedId,
        });
      } catch (error) {
        console.error("Error creating booking:", error);
        res.status(500).json({
          success: false,
          message: "Failed to create booking",
          error: error.message,
        });
      }
    });

    // Get bookings for a specific user with pagination
    app.get("/bookings/user", async (req, res) => {
      try {
        const email = req.query.email;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const [bookings, total] = await Promise.all([
          bookingCollection
            .find({ touristEmail: email })
            .skip(skip)
            .limit(limit)
            .toArray(),
          bookingCollection.countDocuments({ touristEmail: email }),
        ]);

        res.send({
          success: true,
          data: bookings,
          pagination: {
            total,
            page,
            pages: Math.ceil(total / limit),
            limit,
          },
        });
      } catch (error) {
        console.error("Error fetching user bookings:", error);
        res.status(500).send({
          success: false,
          message: "Failed to fetch user bookings",
        });
      }
    });

    // GET: Get a single booking by ID
    app.get("/bookings/:id", async (req, res) => {
      try {
        const bookingId = req.params.id;

        // Validate the booking ID
        if (!ObjectId.isValid(bookingId)) {
          return res.status(400).json({
            success: false,
            message: "Invalid booking ID",
          });
        }

        // Find the booking from the collection
        const booking = await bookingCollection.findOne({
          _id: new ObjectId(bookingId),
        });

        if (!booking) {
          return res.status(404).json({
            success: false,
            message: "Booking not found",
          });
        }

        res.status(200).json({
          success: true,
          message: "Booking retrieved successfully",
          data: booking,
        });
      } catch (error) {
        console.error("Error retrieving booking:", error);
        res.status(500).json({
          success: false,
          message: "Failed to retrieve booking",
          error: error.message,
        });
      }
    });

    // DELETE: Cancel a booking (protected route)
    // DELETE: Cancel a booking by ID (protected route)
    app.delete("/bookings/:id",  async (req, res) => {
      try {
        const bookingId = req.params.id;

        // Validate ID
        if (!ObjectId.isValid(bookingId)) {
          return res.status(400).json({
            success: false,
            message: "Invalid booking ID",
          });
        }

        // Check if the booking belongs to this user
        const booking = await bookingCollection.findOne({
          _id: new ObjectId(bookingId),
        });

        if (!booking) {
          return res.status(404).json({
            success: false,
            message: "Booking not found",
          });
        }

        // Only allow deleting pending & unpaid bookings
        if (
          booking.payment_status !== "unpaid" ||
          booking.status !== "pending"
        ) {
          return res.status(400).json({
            success: false,
            message: "Only unpaid and pending bookings can be canceled",
          });
        }

        const result = await bookingCollection.deleteOne({
          _id: new ObjectId(bookingId),
        });

        res.status(200).json({
          success: true,
          message: "Booking canceled successfully",
          deletedCount: result.deletedCount,
        });
      } catch (error) {
        console.error("Error canceling booking:", error);
        res.status(500).json({
          success: false,
          message: "Failed to cancel booking",
          error: error.message,
        });
      }
    });

    // ************* for tour guide ********
    // / Get assigned tours for guide
    app.get("/assigned-tours", verifyFBToken, async (req, res) => {
      try {
        const guideEmail = req.decoded.email;
        // console.log(req.decoded.email); // Assuming you store guide ID in token
        const tours = await bookingCollection
          .find({
            "tourGuide.email": guideEmail,

            status: { $in: ["pending", "in-review", "accepted"] },
          })
          .sort({ tourDate: 1 })
          .toArray();
        // console.log("Found tours:", tours); // Verify database results

        res.json({
          success: true,
          data: tours,
        });
      } catch (error) {
        console.error("Error fetching assigned tours:", error);
        res.status(500).json({
          success: false,
          message: "Failed to fetch assigned tours",
        });
      }
    });
    // Accept a tour (PUT or PATCH)
    app.patch(
      "/assigned-tours/:tourId/accept",
      verifyFBToken,
      async (req, res) => {
        try {
          const { tourId } = req.params;
          const guideEmail = req.decoded.email;

          // 1. Verify the tour exists and belongs to this guide
          const tour = await bookingCollection.findOne({
            _id: new ObjectId(tourId),
            "tourGuide.email": guideEmail,
            status: "in-review", // Only allow accepting "in-review" tours
          });

          if (!tour) {
            return res.status(404).json({
              success: false,
              message: "Tour not found or not eligible for acceptance",
            });
          }

          // 2. Update the tour status
          const result = await bookingCollection.updateOne(
            { _id: new ObjectId(tourId) },
            { $set: { status: "accepted" } }
          );

          if (result.modifiedCount === 0) {
            return res.status(400).json({
              success: false,
              message: "Failed to accept tour",
            });
          }

          // 3. Send success response
          res.json({
            success: true,
            message: "Tour accepted successfully",
          });
        } catch (error) {
          console.error("Error accepting tour:", error);
          res.status(500).json({
            success: false,
            message: "Internal server error",
          });
        }
      }
    );

    // Reject a tour (PUT or PATCH)
    app.patch(
      "/assigned-tours/:tourId/reject",
      verifyFBToken,
      async (req, res) => {
        try {
          const { tourId } = req.params;
          const guideEmail = req.decoded.email;

          // 1. Verify the tour exists and belongs to this guide
          const tour = await bookingCollection.findOne({
            _id: new ObjectId(tourId),
            "tourGuide.email": guideEmail,
            status: "in-review", // Only allow rejecting "in-review" tours
          });

          if (!tour) {
            return res.status(404).json({
              success: false,
              message: "Tour not found or not eligible for rejection",
            });
          }

          // 2. Update the tour status
          const result = await bookingCollection.updateOne(
            { _id: new ObjectId(tourId) },
            { $set: { status: "rejected" } }
          );

          if (result.modifiedCount === 0) {
            return res.status(400).json({
              success: false,
              message: "Failed to reject tour",
            });
          }

          // 3. Send success response
          res.json({
            success: true,
            message: "Tour rejected successfully",
          });
        } catch (error) {
          console.error("Error rejecting tour:", error);
          res.status(500).json({
            success: false,
            message: "Internal server error",
          });
        }
      }
    );
    //*********************payment */
    // payment method
    app.post("/create-payment-intent", async (req, res) => {
      const amountInCents = req.body.amountInCents;
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amountInCents, // amount in cents
          currency: "usd",
          payment_method_types: ["card"],
        });
        res.json({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    app.post("/payments", async (req, res) => {
      try {
        const paymentInfo = req.body; // এখানে parcelId, transactionId, email, amount, date ইত্যাদি থাকবে

        const bookingId = paymentInfo.bookingId;
        console.log(bookingId);

        // 1️⃣ parce
        const UpdateResult = await bookingCollection.updateOne(
          { _id: new ObjectId(bookingId) },
          {
            $set: {
              status: "in-review",
              payment_status: "paid",
            },
          }
        );
        if (UpdateResult.modifiedCount === 0) {
          return res
            .status(404)
            .send({ message: "parcel not found or already found" });
        }

        // 2️⃣ payments collections-এ পেমেন্ট হিস্টরি সংরক্ষণ করা
        const paymentDoc = {
          email: paymentInfo.email,
          transactionId: paymentInfo.transactionId,
          bookingId: bookingId,
          amount: paymentInfo.amount,
          paymentMethod: paymentInfo.paymentMethod,
          paid_at_string: new Date().toISOString(), // সময় রেকর্ড
          paid_at: new Date(), // সময় রেকর্ড
        };

        const paymentResult = await paymentCollections.insertOne(paymentDoc);

        res.send({
          success: true,
          message: "Payment processed successfully",
          insertedId: paymentResult.insertedId,
        });
      } catch (error) {
        console.error("❌ Payment Save Error:", error);
        res.status(500).send({ success: false, message: "Server Error" });
      }
    });

    // get payment history
    app.get("/payments", async (req, res) => {
      // console.log( 'headers in payments ' ,req.headers)
      try {
        const userEmail = req.query.email;
        // console.log("decoded ", req.decoded);
        // if (req.decoded.email !== userEmail) {
        // return res.status(403).send({ message: "Forbidden Access" });
        // }

        const query = userEmail ? { email: userEmail } : {};
        const options = { sort: { paid_at: -1 } };
        const result = await paymentCollections.find(query, options).toArray();

        res.send(result);
      } catch (err) {
        console.log("error facing payment history ", err);
        res.status(500).send({ message: "Failed to get payment" });
      }
    });

    // ******Stroy***

    app.post("/stories", verifyFBToken, async (req, res) => {
      try {
        // 1. Get user information from token
        const userEmail = req.decoded.email;
        const user = await userCollections.findOne({ email: userEmail });

        if (!user) {
          return res.status(404).json({
            success: false,
            message: "User not found",
          });
        }

        // 2. Validate request body
        const { title, description, images } = req.body;

        if (!title || !description || !images) {
          return res.status(400).json({
            success: false,
            message: "Title, description and images are required",
          });
        }

        if (images.length === 0 || images.length > 10) {
          return res.status(400).json({
            success: false,
            message: "You must provide 1-10 images",
          });
        }

        // 3. Validate image URLs
        const isValidUrl = (url) => {
          try {
            new URL(url);
            return /\.(jpg|jpeg|png|webp|avif|gif|svg)$/.test(
              url.toLowerCase()
            );
          } catch {
            return false;
          }
        };

        const invalidImages = images.filter((url) => !isValidUrl(url));
        if (invalidImages.length > 0) {
          return res.status(400).json({
            success: false,
            message: "Invalid image URLs detected",
            invalidImages,
          });
        }

        // 4. Create story object
        const newStory = {
          title: title.trim(),
          description: description.trim(),
          images,
          author: {
            id: user._id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
          status: "published", // or "draft" based on your requirements
          createdAt: new Date(),
          updatedAt: new Date(),
          likes: 0,
          views: 0,
          comments: [],
        };

        // 5. Save to database
        const result = await storiesCollection.insertOne(newStory);

        // 6. Return response
        res.status(201).json({
          success: true,
          message: "Story published successfully",
          data: {
            id: result.insertedId,
            ...newStory,
          },
        });
      } catch (error) {
        console.error("Error creating story:", error);
        res.status(500).json({
          success: false,
          message: "Failed to publish story",
          error: error.message,
        });
      }
    });

    // Get specific users
    app.get("/stories/user/:email", verifyFBToken, async (req, res) => {
      try {
        const email = req.decoded.email;
        if (req.decoded.email !== email) {
          return res
            .status(403)
            .json({ success: false, message: "Unauthorized" });
        }

        const stories = await storiesCollection
          .find({ "author.email": email })
          .sort({ createdAt: -1 })
          .toArray();

        res.json({ success: true, data: stories });
      } catch (error) {
        res
          .status(500)
          .json({ success: false, message: "Failed to fetch stories" });
      }
    });

    // story delete by spacefic users
    app.delete("/stories/:id", verifyFBToken, async (req, res) => {
      try {
        const storyId = req.params.id;
        const story = await storiesCollection.findOne({
          _id: new ObjectId(storyId),
        });

        if (!story) {
          return res
            .status(404)
            .json({ success: false, message: "Story not found" });
        }

        if (story.author.email !== req.decoded.email) {
          return res
            .status(403)
            .json({ success: false, message: "Unauthorized" });
        }

        await storiesCollection.deleteOne({ _id: new ObjectId(storyId) });
        res.json({ success: true, message: "Story deleted successfully" });
      } catch (error) {
        res
          .status(500)
          .json({ success: false, message: "Failed to delete story" });
      }
    });

    // @route   PATCH /stories/:id/images
    // @desc    Update story images (add/remove)
    // @access  Private
    app.patch("/stories/:id/images", verifyFBToken, async (req, res) => {
      try {
        const { imagesToRemove = [], imagesToAdd = [] } = req.body;
        const storyId = req.params.id;

        // Verify story exists
        const story = await storiesCollection.findOne({
          _id: new ObjectId(storyId),
        });

        if (!story) {
          return res.status(404).json({
            success: false,
            message: "Story not found",
          });
        }

        // Verify user is the author
        if (story.author.email !== req.decoded.email) {
          return res.status(403).json({
            success: false,
            message: "Unauthorized",
          });
        }

        // Prepare update operations
        const updateDoc = {};

        if (imagesToRemove.length > 0) {
          updateDoc.$pull = { images: { $in: imagesToRemove } };
        }

        if (imagesToAdd.length > 0) {
          updateDoc.$push = { images: { $each: imagesToAdd } };
        }

        // Always update the timestamp
        updateDoc.$set = { updatedAt: new Date() };

        const result = await storiesCollection.updateOne(
          { _id: new ObjectId(storyId) },
          updateDoc
        );

        if (result.modifiedCount === 1) {
          const updatedStory = await storiesCollection.findOne({
            _id: new ObjectId(storyId),
          });

          return res.json({
            success: true,
            message: "Images updated successfully",
            data: updatedStory,
          });
        }

        return res.status(400).json({
          success: false,
          message: "No changes made to images",
        });
      } catch (error) {
        console.error("Error updating story images:", error);
        return res.status(500).json({
          success: false,
          message: "Failed to update story images",
          error: error.message,
        });
      }
    });

    // / @route   PATCH /stories/:id
    // @desc    Update story content (title, description)
    // @access  Private (only story author can update)
    app.patch("/stories/:id", verifyFBToken, async (req, res) => {
      try {
        const { title, description } = req.body;
        const storyId = req.params.id;

        // Verify story exists and user is author
        const story = await storiesCollection.findOne({
          _id: new ObjectId(storyId),
        });

        if (!story) {
          return res.status(404).json({
            success: false,
            message: "Story not found",
          });
        }

        if (story.author.email !== req.decoded.email) {
          return res.status(403).json({
            success: false,
            message: "Unauthorized",
          });
        }

        // Update story
        const result = await storiesCollection.updateOne(
          { _id: new ObjectId(storyId) },
          {
            $set: {
              title: title.trim(),
              description: description.trim(),
              updatedAt: new Date(),
            },
          }
        );

        if (result.modifiedCount === 1) {
          const updatedStory = await storiesCollection.findOne({
            _id: new ObjectId(storyId),
          });

          res.json({
            success: true,
            message: "Story updated successfully",
            data: updatedStory,
          });
        } else {
          throw new Error("Failed to update story");
        }
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to update story",
          error: error.message,
        });
      }
    });

    // @route   GET /stories/:id
    // @desc    Get a single story by ID
    // @access  Public
    app.get("/stories/:id", async (req, res) => {
      try {
        const story = await storiesCollection.findOne({
          _id: new ObjectId(req.params.id),
        });

        if (!story) {
          return res.status(404).json({
            success: false,
            message: "Story not found",
          });
        }

        // Increment view count
        await storiesCollection.updateOne(
          { _id: new ObjectId(req.params.id) },
          { $inc: { views: 1 } }
        );

        res.json({
          success: true,
          data: story,
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to fetch story",
        });
      }
    });

    // stroy section for community page : like share ,and update a comment
    // @route   GET /stories
    // @desc    Get all published stories for community page
    // @access  Public
    app.get("/stories", async (req, res) => {
      try {
        const {
          page = 1,
          limit = 10,
          sort = "createdAt",
          order = "desc",
        } = req.query;

        const options = {
          skip: (page - 1) * limit,
          limit: parseInt(limit),
          sort: { [sort]: order === "desc" ? -1 : 1 },
        };

        const [stories, total] = await Promise.all([
          storiesCollection.find({ status: "published" }, options).toArray(),
          storiesCollection.countDocuments({ status: "published" }),
        ]);

        res.json({
          success: true,
          data: stories,
          pagination: {
            total,
            page: parseInt(page),
            pages: Math.ceil(total / limit),
            limit: parseInt(limit),
          },
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to fetch stories",
        });
      }
    });

    // @route   PATCH /stories/:id/like
    // @desc    Like/unlike a story
    // @access  Private
    app.patch("/stories/:id/like", verifyFBToken, async (req, res) => {
      try {
        const storyId = req.params.id;
        const userId = req.decoded.uid;

        const story = await storiesCollection.findOne({
          _id: new ObjectId(storyId),
        });

        if (!story) {
          return res.status(404).json({
            success: false,
            message: "Story not found",
          });
        }

        const isLiked = story.likedBy?.includes(userId);
        const updateOperation = isLiked
          ? {
              $inc: { likes: -1 },
              $pull: { likedBy: userId },
            }
          : {
              $inc: { likes: 1 },
              $push: { likedBy: userId },
            };

        const result = await storiesCollection.updateOne(
          { _id: new ObjectId(storyId) },
          {
            ...updateOperation,
            $set: { updatedAt: new Date() },
          }
        );

        if (result.modifiedCount === 1) {
          res.json({
            success: true,
            message: isLiked ? "Story unliked" : "Story liked",
            action: isLiked ? "unlike" : "like",
          });
        } else {
          throw new Error("Failed to update like status");
        }
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to update like status",
        });
      }
    });

    // @route   POST /stories/:id/comments
    // @desc    Add comment to a story
    // @access  Private
    app.post("/stories/:id/comments", verifyFBToken, async (req, res) => {
      try {
        const { text } = req.body;
        const storyId = req.params.id;
        const user = await userCollections.findOne({
          email: req.decoded.email,
        });

        if (!text || text.trim().length === 0) {
          return res.status(400).json({
            success: false,
            message: "Comment text is required",
          });
        }

        const newComment = {
          id: new ObjectId(),
          text: text.trim(),
          author: {
            id: user._id,
            name: user.name,
            image: user.image,
          },
          createdAt: new Date(),
        };

        const result = await storiesCollection.updateOne(
          { _id: new ObjectId(storyId) },
          {
            $push: { comments: newComment },
            $set: { updatedAt: new Date() },
          }
        );

        if (result.modifiedCount === 1) {
          res.status(201).json({
            success: true,
            message: "Comment added",
            comment: newComment,
          });
        } else {
          throw new Error("Failed to add comment");
        }
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to add comment",
        });
      }
    });

    // @route   GET /stories/:id/share-data
    // @desc    Get story data for sharing
    // @access  Public
    app.get("/stories/:id/share-data", async (req, res) => {
      try {
        const story = await storiesCollection.findOne(
          { _id: new ObjectId(req.params.id) },
          { projection: { title: 1, description: 1, images: 1, author: 1 } }
        );

        if (!story) {
          return res.status(404).json({
            success: false,
            message: "Story not found",
          });
        }

        res.json({
          success: true,
          data: {
            url: `${process.env.CLIENT_URL}/stories/${req.params.id}`,
            title: story.title,
            description: story.description.substring(0, 100) + "...",
            image: story.images[0],
            author: story.author.name,
          },
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to get share data",
        });
      }
    });
    // @route   GET /stories/random
    // @desc    Get random stories
    // @access  Public
    app.get("/stories-random", async (req, res) => {
      try {
        const limit = parseInt(req.query.limit) || 4;
        const stories = await storiesCollection
          .aggregate([
            { $match: { status: "published" } },
            { $sample: { size: limit } },
          ])
          .toArray();

        res.json({
          success: true,
          data: stories,
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: "Failed to fetch random stories",
        });
      }
    });

    /**
     * @route GET /admin/users
     * @desc Get paginated and filtered list of users (Admin only)
     * @access Private (Admin)
     */
    app.get("/admin/users", verifyFBToken, verifyAdmin, async (req, res) => {
      try {
        // Validate and parse query parameters
        const {
          search = "",
          role = "",
          page = 1,
          limit = 10,
          sort = "createdAt",
          order = "desc",
        } = req.query;

        // Validate numeric parameters
        const parsedPage = Math.max(1, parseInt(page));
        const parsedLimit = Math.min(Math.max(1, parseInt(limit)), 100); // Cap at 100 items per page

        // Validate sort order
        const validSortFields = [
          "name",
          "email",
          "role",
          "createdAt",
          "updatedAt",
        ];
        const sortOrder = order.toLowerCase() === "asc" ? 1 : -1;

        if (!validSortFields.includes(sort)) {
          return res.status(400).json({
            success: false,
            message: `Invalid sort field. Valid fields are: ${validSortFields.join(
              ", "
            )}`,
          });
        }

        // Build query
        const query = {};

        // Search filter (name or email)
        if (search.trim()) {
          query.$or = [
            { name: { $regex: search.trim(), $options: "i" } },
            { email: { $regex: search.trim(), $options: "i" } },
          ];
        }

        // Role filter
        if (role && ["tourist", "tour-guide", "admin"].includes(role)) {
          query.role = role;
        }

        // Calculate skip value
        const skip = (parsedPage - 1) * parsedLimit;

        // Get paginated results and total count in parallel
        const [users, total] = await Promise.all([
          userCollections
            .find(query, {
              projection: {
                password: 0, // Exclude sensitive fields
                __v: 0,
              },
            })
            .sort({ [sort]: sortOrder })
            .skip(skip)
            .limit(parsedLimit)
            .toArray(),

          userCollections.countDocuments(query),
        ]);

        // Prepare response
        const response = {
          success: true,
          data: users,
          pagination: {
            total,
            page: parsedPage,
            pages: Math.ceil(total / parsedLimit),
            limit: parsedLimit,
            hasNext: parsedPage * parsedLimit < total,
            hasPrev: parsedPage > 1,
          },
          filters: {
            search: search.trim(),
            role: role || "all",
          },
          sort: {
            field: sort,
            order: order,
          },
        };

        // Cache control headers
        res.set("Cache-Control", "private, max-age=60");
        res.json(response);
      } catch (error) {
        console.error("Error in /admin/users:", error);

        // Differentiate between server errors and validation errors
        const statusCode = error.name === "ValidationError" ? 400 : 500;

        res.status(statusCode).json({
          success: false,
          message: error.message || "Failed to fetch users",
          error:
            process.env.NODE_ENV === "development"
              ? {
                  name: error.name,
                  stack: error.stack,
                }
              : undefined,
        });
      }
    });

    // * @access Private (Admin) * @desc Update a user's role   * @route PATCH /admin/users/:userId/role

    app.patch(
      "/admin/users/:userId/role",
      verifyFBToken,
      verifyAdmin,
      async (req, res) => {
        try {
          const { userId } = req.params;
          const { role } = req.body;

          // Validate ObjectId format
          if (!ObjectId.isValid(userId)) {
            return res.status(400).json({
              success: false,
              message: "Invalid user ID format",
            });
          }

          // Validate role
          const validRoles = ["tourist", "tour-guide", "admin"];
          if (!validRoles.includes(role)) {
            return res.status(400).json({
              success: false,
              message: "Invalid role specified",
            });
          }

          // Check if user exists
          const userExists = await userCollections.findOne({
            _id: new ObjectId(userId),
          });

          if (!userExists) {
            return res.status(404).json({
              success: false,
              message: "User not found",
            });
          }

          // Prevent modifying own role
          if (userExists.email === req.decoded.email) {
            return res.status(403).json({
              success: false,
              message: "You cannot modify your own role",
            });
          }

          // Update role
          const result = await userCollections.updateOne(
            { _id: new ObjectId(userId) },
            { $set: { role } }
          );

          if (result.modifiedCount === 0) {
            return res.status(400).json({
              success: false,
              message: "No changes made to user role",
            });
          }

          res.json({
            success: true,
            message: "User role updated successfully",
            newRole: role,
          });
        } catch (error) {
          console.error("Role update error:", error);
          res.status(500).json({
            success: false,
            message: "Internal server error",
            error:
              process.env.NODE_ENV === "development"
                ? error.message
                : undefined,
          });
        }
      }
    );

    // DELETE /admin/users/:id
    app.delete("/admin/users/:id", async (req, res) => {
      try {
        const userId = req.params.id;

        // Simple ObjectID validation
        if (!ObjectId.isValid(userId)) {
          return res.status(400).json({
            success: false,
            message: "Invalid user ID format",
          });
        }

        const result = await userCollections.deleteOne({
          _id: new ObjectId(userId),
        });

        if (result.deletedCount === 1) {
          return res.json({
            success: true,
            message: "User deleted successfully",
          });
        } else {
          return res.status(404).json({
            success: false,
            message: "User not found",
          });
        }
      } catch (err) {
        console.error("Delete user error:", err);
        return res.status(500).json({
          success: false,
          message: "Failed to delete user",
        });
      }
    });

    // Add this to your server.js or routes file
    app.get("/admin/stats", verifyFBToken, async (req, res) => {
      try {
        // Run all stats queries in parallel
        const [
          totalPayments,
          totalGuides,
          totalPackages,
          totalTourists,
          totalStories,
        ] = await Promise.all([
          // Total payments sum
          paymentCollections
            .aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }])
            .toArray(),

          // Total tour guides
          userCollections.countDocuments({ role: "tour-guide" }),

          // Total packages
          packageCollection.countDocuments({}),

          // Total tourists
          userCollections.countDocuments({ role: "tourist" }),

          // Total stories
          storiesCollection.countDocuments({ status: "published" }),
        ]);

        res.json({
          success: true,
          data: {
            totalPayments: totalPayments[0]?.total || 0,
            totalGuides,
            totalPackages,
            totalTourists,
            totalStories,
          },
        });
      } catch (error) {
        console.error("Error fetching admin stats:", error);
        res.status(500).json({
          success: false,
          message: "Failed to fetch admin statistics",
        });
      }
    });

    // ////////////************** */ dashbord home
    //     app.get("/tourist/dashboard-stats", verifyFBToken, async (req, res) => {
    //   try {
    //     const userEmail = req.decode.email;

    //     // 1️⃣ Find user
    //     const user = await userCollections.findOne({ email: userEmail });

    //     // 2️⃣ Total bookings
    //     const totalBookings = await bookingCollection.countDocuments({ touristEmail: userEmail });

    //     // 3️⃣ Upcoming trips (only one nearest future trip)
    //     const today = new Date();
    //     const nextTrip = await bookingCollection
    //       .find({
    //         touristEmail: userEmail,
    //         tourDate: { $gte: today },
    //         status: "Accepted",
    //       })
    //       .sort({ tourDate: 1 })
    //       .limit(1)
    //       .toArray();

    //     // 4️⃣ Total stories
    //     const totalStories = await storiesCollection.countDocuments({ authorEmail: userEmail });

    //     res.send({
    //       success: true,
    //       data: {
    //         user: {
    //           name: user?.name || "Tourist",
    //         },
    //         totalBookings,
    //         totalStories,
    //         upcomingTrips: nextTrip.length,
    //         nextTrip: nextTrip[0] || null,
    //       },
    //     });
    //   } catch (error) {
    //     console.error("Error in /tourist/dashboard-stats:", error);
    //     res.status(500).send({
    //       success: false,
    //       message: "Failed to fetch tourist dashboard stats",
    //     });
    //   }
    // });

    app.get("/tourist/dashboard-stats", verifyFBToken, async (req, res) => {
      try {
        // Run all stats queries in parallel
        const [
          totalPayments,
          totalGuides,
          totalPackages,
          totalTourists,
          totalStories,
          totalUsers,
        ] = await Promise.all([
          // Total payments sum
          paymentCollections
            .aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }])
            .toArray(),

          // Total tour guides
          userCollections.countDocuments({ role: "tour-guide" }),

          // Total packages
          packageCollection.countDocuments({}),

          // Total tourists
          userCollections.countDocuments({ role: "tourist" }),

          // Total stories
          storiesCollection.countDocuments({ status: "published" }),
          //
          // totlalUsers
          userCollections.countDocuments({}),
        ]);

        res.json({
          success: true,
          data: {
            totalPayments: totalPayments[0]?.total || 0,
            totalGuides,
            totalPackages,
            totalTourists,
            totalStories,
            totalUsers,
          },
        });
      } catch (error) {
        console.error("Error fetching admin stats:", error);
        res.status(500).json({
          success: false,
          message: "Failed to fetch admin statistics",
        });
      }
    });

    // ///////////////////////////////////////
    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
    // Ensures that the client will close when you finish/error
    //await client.close();
  }
}
run().catch(console.dir);

// Root route
app.get("/", (req, res) => {
  res.send("The Tourist Guide server is running!");
});

// Server listen
app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});
