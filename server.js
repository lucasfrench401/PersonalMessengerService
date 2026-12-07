import express from "express";
import session from "express-session";
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/* Create an Express application and configure middleware */
const app = express();
app.set("view engine", "ejs");
const PORT = process.env.PORT || 3000;
app.use((req, res, next) => {
  console.log(
    `[MESSENGER LOGGING]${req.method} ${req.path}`);
  next();
});
app.use(express.static("public"));
app.use(express.urlencoded({ extended: false }));

/* Session configuration */
app.use(session({
  name: "messenger.sid",
  secret: randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax" }
}));

app.use((req, res, next) => {
  res.locals.signedInUser = req.session.user ?? null;
  next();
});

// Helper function for personalized confirmation
function escapeHTML(value) {
  return String(value)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#39;");
}

function requestLogger(req, res, next) {
  const time = new Date().toLocaleTimeString();
  console.log(`[Request] ${time} | ${req.method} ${req.path}`);
  next();
}

app.use(requestLogger);

const users = new Map();
const hashPassword = promisify(scrypt);

const messages = [];


 /* Helper functions for user authentication and session management */

function findUserById(id) {
  return [...users.values()].find((user) => user.id === id);
}

function requireSignIn(req, res, next) {
  const user = findUserById(req.session.user?.id);

  if (!user) {
    return res.redirect(303, "/login");
  }

  req.account = user;
  next();
}

function findChatPartner(req, res, next) {
  const partner = findUserById(req.params.friendId);

  if (!partner || partner.id === req.account.id) {
    return res.status(404).send("User not found.");
  }

  req.chatPartner = partner;
  next();
}

//Home route
app.get("/", (req, res) => {
  res.render("home", {
    pageTitle: "Welcome to the Messenger Server"
  });
});

//About route
app.get("/about", (req, res) => {
  res.render("about", {
    pageTitle: "About the Messenger Server"
  });
});

//Friends and Blocked Users routes

app.get("/friends", requireSignIn, (req, res) => {
  const friends = [...users.values()]
    .filter((user) =>
      user.id !== req.account.id && !req.account.blockedUserIds.has(user.id)
    )
    .map((user) => ({ id: user.id, name: user.username }));

  res.render("friends", { pageTitle: "Friends List", friends });
});

app.get("/blocked", requireSignIn, (req, res) => {
  const blockedFriends = [...users.values()]
    .filter((user) => req.account.blockedUserIds.has(user.id))
    .map((user) => ({ id: user.id, name: user.username }));

  res.render("blocked", { pageTitle: "Blocked Users", blockedFriends });
});

app.post("/blocked/:friendId/block", requireSignIn, findChatPartner, (req, res) => {
  req.account.blockedUserIds.add(req.chatPartner.id);
  return res.redirect(303, "/blocked");
});

app.post("/blocked/:friendId/unblock", requireSignIn, findChatPartner, (req, res) => {
  req.account.blockedUserIds.delete(req.chatPartner.id);
  return res.redirect(303, "/blocked");
});

// Text and Font customization route 
app.get("/font", (req, res) => {
  res.render("font", {
    pageTitle: "Text and Font Customization"
  });
});

// Messaging API route
app.get("/api/messages", requireSignIn, (req, res) => {
  const{ id } = req.account;
  res.json(messages.filter(({ senderId, recipientId }) =>
    senderId === id || recipientId === id
  ));
});

// Support/Feedback route
app.get("/support", (req, res) => {
  res.render("support", {
        pageTitle: "Support and Feedback",
        feedbackHints: "Feedback Suggestions:",

        suggestions: [
      "Unhappiness with application features. Bugs our team may have missed. Problems with other users."
    ]
  });
});

//The post route for the support form submission
app.post("/support", (req, res) => {
  const name = req.body.name;
  const category = req.body.category;
  const message = req.body.message;

  if(
    typeof name !== "string" ||
    typeof category !== "string" ||
    typeof message !== "string"
  ) {
    return res.status(400).send(
      "Please provide valid input for all fields."
    );
  }

  console.log("Name", name);
  console.log("Category", category);
  console.log("Message", message);

  res.send(`
    <h1>Thank you for your submission!</h1>
    <p>
      ${escapeHTML(name)}, we have received your ${escapeHTML(category)} request.
    </p>

    <p>
      We will review your message and get back to you as soon as possible.
    </p>

    <a href="/">Back to Home Page</a><br>
    <a href="/support">Submit another request</a>
  `);
});


      //TODO: Add more routes for messaging functionality 
function requireOpenConversation(req, res, next) {
  const { account, chatPartner } = req;

  if (account.blockedUserIds.has(chatPartner.id)) {
    return res.redirect(303, "/blocked");
  }

  if (chatPartner.blockedUserIds.has(account.id)) {
    return res.status(403).send("This conversation is unavailable.");
  }

  next();
}

app.get("/chat/:friendId",
  requireSignIn, findChatPartner, requireOpenConversation, (req, res) => {
    const { account, chatPartner } = req;
    const conversation = messages.filter(({ senderId, recipientId }) =>
      (senderId === account.id && recipientId === chatPartner.id) ||
      (senderId === chatPartner.id && recipientId === account.id)
    );

    if (req.query.format === "json") {
      res.set("Cache-Control", "no-store");
      return res.json(conversation.map((message) => ({
        id: message.id,
        sender: message.senderId === account.id ? "You" : chatPartner.username,
        content: message.content
    })));
}

    res.render("chat", {
      pageTitle: `Chat with ${chatPartner.username}`,
      friend: { id: chatPartner.id, name: chatPartner.username },
      currentUserId: account.id,
      conversation
    });
  }
);

app.post("/chat/:friendId",
  requireSignIn, findChatPartner, requireOpenConversation, (req, res) => {
    const { account, chatPartner } = req;
    const content = typeof req.body?.content === "string"
      ? req.body.content.trim()
      : "";

    if (!content || content.length > 1000) {
      return res.status(400).send("Enter a message between 1 and 1,000 characters.");
    }

    messages.push({
      id: randomUUID(),
      senderId: account.id,
      recipientId: chatPartner.id,
      content,
      timestamp: new Date().toISOString()
    });

    console.log(`[Message Sent] ${account.username} to ${chatPartner.username}`);
    return res.redirect(303, `/chat/${encodeURIComponent(chatPartner.id)}`);
  }
);


function showRegister(res, error = "") {
  return res.render("register", {
    pageTitle: "Create an Account",
    error
  });
}

app.get("/register", (req, res) => showRegister(res));

/* Registration route */

app.post("/register", async (req, res) => {
  const username = typeof req.body?.username === "string"
    ? req.body.username.trim()
    : "";
  const password = req.body?.password;

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return showRegister(res.status(400),
      "Use 3–20 letters, numbers, or underscores for your username.");
  }

  if (typeof password !== "string" || password.length < 8 || password.length > 64) {
    return showRegister(res.status(400),
      "Use a password between 8 and 64 characters.");
  }

  const salt = randomBytes(16).toString("hex");
  const passwordHash = (await hashPassword(password, salt, 64)).toString("hex");
  const usernameKey = username.toLowerCase();

  if (users.has(usernameKey)) {
    return showRegister(res.status(409), "That username is already taken.");
  }

  users.set(usernameKey, {
    id: randomUUID(),
    username,
    salt,
    passwordHash,
    blockedUserIds: new Set()
  });

  return res.redirect(303, "/register/success");
});

app.get("/register/success", (req, res) => {
  res.render("account-created", { pageTitle: "Account Created" });
});

/* Login and logout routes */

function showLogin(res, error = "") {
  return res.render("login", { pageTitle: "Sign In", error });
}

app.get("/login", (req, res) => showLogin(res));

app.post("/login", async (req, res, next) => {
  const username = typeof req.body?.username === "string"
    ? req.body.username.trim().toLowerCase()
    : "";
  const password = req.body?.password;
  const user = users.get(username);
  const error = "Incorrect username or password.";

  if (!user || typeof password !== "string" || password.length < 8 || password.length > 64) {
    return showLogin(res.status(401), error);
  }

  const enteredHash = await hashPassword(password, user.salt, 64);
  const savedHash = Buffer.from(user.passwordHash, "hex");

  if (!timingSafeEqual(enteredHash, savedHash)) {
    return showLogin(res.status(401), error);
  }

  req.session.regenerate((err) => {
    if (err) return next(err);

    req.session.user = { id: user.id, username: user.username };
    req.session.save((err) => {
      if (err) return next(err);
      return res.redirect(303, "/");
    });
  });
});

app.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("messenger.sid");
    return res.redirect(303, "/login");
  });
});

 /*404 and 500 error handling routes */

/*app.get("/test-error", (req, res, next) => {
  next(new Error("Test Error"));
});*/

app.use((req, res) => {
  res.status(404).render("404", {
    pageTitle: "Page Not Found"
  });
});

app.use((err, req, res, next) => {
  console.error("[Application Error]", err);

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).render("500", {
    pageTitle: "Something Went Wrong"
  });
});

app.listen(PORT, () => {
  console.log(`Personal Messenger Server is running on ${PORT}`);
});