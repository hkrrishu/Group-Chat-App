const messages = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const searchChats = document.getElementById("searchChats");

const token = localStorage.getItem("token");
const currentUserId = Number(localStorage.getItem("userId"));
const currentUserEmail = localStorage.getItem("email");

if (!token || !currentUserEmail) {
  window.location.href = "../login/login.html";
}

let socket;
let currentRoom = null;
let currentGroupId = null;

// Generate a unique room ID using two email addresses
function generateRoomId(email1, email2) {
  return [email1, email2].sort().join("-");
}

// Display a message
function displayMessage(data) {
  const message = document.createElement("div");

  if (Number(data.userId) === currentUserId) {
    message.className = "message sent";
  } else {
    message.className = "message received";
  }

  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = data.message;

  const time = document.createElement("small");
  time.textContent = new Date(data.createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  content.appendChild(time);
  message.appendChild(content);
  messages.appendChild(message);

  messages.scrollTop = messages.scrollHeight;
}

// Load messages for the selected room
async function getMessages(roomId) {
  try {
    const response = await axios.get(
      `http://localhost:3000/message/get?roomId=${encodeURIComponent(roomId)}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    // Do not display an old response if the user switched rooms
    if (currentRoom !== roomId) return;

    messages.innerHTML = "";

    response.data.messages.forEach(function (data) {
      displayMessage(data);
    });
  } catch (err) {
    console.log("Error fetching messages:", err);
  }
}

// Connect to Socket.IO
socket = io("http://localhost:3000", {
  auth: {
    token: token,
  },
});

socket.on("connect", function () {
  console.log("Connected to Socket.IO:", socket.id);

  // Rejoin the previous room after reconnecting
  if (currentRoom) {
    socket.emit("join-room", currentRoom);
  }
});

socket.on("connect_error", function (err) {
  console.log("Socket connection error:", err.message);
});

// Find user and join their personal room
searchChats.addEventListener("keydown", async function (e) {
  if (e.key !== "Enter") return;

  e.preventDefault();

  const otherEmail = searchChats.value.trim();

  if (!otherEmail) return;

  try {
    const response = await axios.get(
      `http://localhost:3000/user/find?email=${encodeURIComponent(otherEmail)}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    const otherUser = response.data.user;

    // Generate the unique room ID
    const roomId = generateRoomId(currentUserEmail, otherUser.email);

    // Leave the previous room
    // Leave the previously opened group
    if (currentGroupId) {
      socket.emit("leave-group", currentGroupId);
      currentGroupId = null;
    }

    // Leave the previous personal room
    if (currentRoom) {
      socket.emit("join-room", currentRoom);
    }

    if (currentGroupId) {
      socket.emit("join-group", currentGroupId);
    }

    // Set the new room
    currentRoom = roomId;

    localStorage.setItem("roomName", roomId);
    localStorage.setItem("otherUserEmail", otherUser.email);

    // Update chat header
    document.getElementById("headerName").innerText = otherUser.name;
    document.getElementById("headerAvatar").innerText = otherUser.name
      .charAt(0)
      .toUpperCase();

    // Join the new room
    socket.emit("join-room", roomId);

    // Clear old messages and load this room's messages
    messages.innerHTML = "";
    await getMessages(roomId);

    searchChats.value = "";

    console.log("Joined room:", roomId);
  } catch (err) {
    alert(
      err.response ? err.response.data.message : "Unable to connect to server",
    );
  }
});

// Send message to the selected room
messageForm.addEventListener("submit", function (e) {
  e.preventDefault();

  const text = messageInput.value.trim();

  if (!text) return;

  if (currentGroupId) {
    socket.emit("send-group-message", {
      message: text,
    });
  } else if (currentRoom) {
    socket.emit("sendMessage", {
      message: text,
    });
  } else {
    alert("Open a personal chat or group first.");
    return;
  }

  messageInput.value = "";
});

// Receive messages from the selected room
socket.on("Message", function (data) {
  // Ignore messages from other rooms
  if (data.roomId !== currentRoom) return;

  displayMessage(data);
});

const createGroupBtn = document.getElementById("createGroupBtn");
const createGroupDialog = document.getElementById("createGroupDialog");
const createGroupForm = document.getElementById("createGroupForm");
const cancelGroupBtn = document.getElementById("cancelGroupBtn");
const groupList = document.getElementById("groupList");

// Open group creation dialog
createGroupBtn.addEventListener("click", function () {
  createGroupDialog.showModal();
});

// Close group creation dialog
cancelGroupBtn.addEventListener("click", function () {
  createGroupDialog.close();
});

// Create a new group
createGroupForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  const name = document.getElementById("groupName").value.trim();

  const emails = document
    .getElementById("groupEmails")
    .value.split(",")
    .map((email) => email.trim())
    .filter((email) => email);

  try {
    const response = await axios.post(
      "http://localhost:3000/group/create",
      {
        name: name,
        emails: emails,
      },
      {
        headers: {
          Authorization: token,
        },
      },
    );

    alert("Group created successfully!");

    createGroupForm.reset();
    createGroupDialog.close();

    // Refresh group list
    await loadGroups();

    // Open the newly created group
    openGroup(response.data.group);
  } catch (err) {
    alert(err.response ? err.response.data.message : "Unable to create group");
  }
});

// Load all groups belonging to the logged-in user
async function loadGroups() {
  try {
    const response = await axios.get("http://localhost:3000/group/all", {
      headers: {
        Authorization: token,
      },
    });

    groupList.innerHTML = "";

    response.data.groups.forEach(function (group) {
      const button = document.createElement("button");

      button.className = "chat-item";
      button.type = "button";

      const avatar = document.createElement("div");
      avatar.className = "chat-avatar blue";
      avatar.textContent = group.name.charAt(0).toUpperCase();

      const details = document.createElement("div");
      details.className = "chat-details";

      const name = document.createElement("strong");
      name.textContent = group.name;

      details.appendChild(name);
      button.appendChild(avatar);
      button.appendChild(details);

      button.addEventListener("click", function () {
        openGroup(group);
      });

      groupList.appendChild(button);
    });
  } catch (err) {
    console.log("Error loading groups:", err);
  }
}

// Open a group conversation
async function openGroup(group) {
  // Leave previous personal chat
  if (currentRoom) {
    socket.emit("leave-room", currentRoom);
    currentRoom = null;
  }

  // Leave previously opened group
  if (currentGroupId) {
    socket.emit("leave-group", currentGroupId);
  }

  currentGroupId = group.id;

  document.getElementById("headerName").innerText = group.name;
  document.getElementById("headerAvatar").innerText = group.name
    .charAt(0)
    .toUpperCase();

  messages.innerHTML = "";

  // Join the group room
  socket.emit("join-group", group.id);

  // Load previous group messages
  try {
    const response = await axios.get(
      `http://localhost:3000/group/${group.id}/messages`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    // Avoid showing messages from a group that is no longer open
    if (currentGroupId !== group.id) return;

    response.data.messages.forEach(function (data) {
      displayMessage(data);
    });
  } catch (err) {
    console.log("Error loading group messages:", err);
  }
}

// Receive group messages
socket.on("GroupMessage", function (data) {
  if (!currentGroupId) return;

  if (data.roomId !== `group-${currentGroupId}`) return;

  displayMessage(data);
});

// Show group-related errors
socket.on("group-error", function (message) {
  alert(message);
});

// Load groups when the page opens
loadGroups();
