
const messages = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const searchChats = document.getElementById("searchChats");

const attachBtn = document.getElementById("attachBtn");
const fileInput = document.getElementById("fileInput");

const token = localStorage.getItem("token");
const currentUserId = Number(localStorage.getItem("userId"));
const currentUserEmail = localStorage.getItem("email");

const API_URL = "http://localhost:3000";

if (!token || !currentUserEmail) {
  window.location.href = "../login/login.html";
}

let socket;

let currentRoom = null;
let currentGroupId = null;
let currentOtherUserId = null;

// ---------------------------------------
// GEMINI AI CHAT SUGGESTIONS
// ---------------------------------------

const typingSuggestions = document.getElementById("typingSuggestions");
const smartReplies = document.getElementById("smartReplies");
const aiTone = document.getElementById("aiTone");

let typingTimer = null;
let typingRequestId = 0;
let replyRequestId = 0;

// Get recent chat messages for Gemini
function getRecentChatContext() {
  const messageElements = messages.querySelectorAll(".message");

  const recentMessages = [];

  messageElements.forEach(function (element) {
    const content = element.querySelector(".message-content");

    if (content) {
      recentMessages.push(content.innerText.trim());
    }
  });

  return recentMessages.slice(-5);
}

// Clear AI suggestions
function clearTypingSuggestions() {
  typingSuggestions.innerHTML = "";
}

function clearSmartReplies() {
  smartReplies.innerHTML = "";
}

// Clear suggestions and invalidate old requests when switching chats
function clearAIForChatSwitch() {
  clearTimeout(typingTimer);

  typingRequestId++;
  replyRequestId++;

  clearTypingSuggestions();
  clearSmartReplies();
}

// Create clickable AI suggestion buttons
function showAISuggestions(container, items, label, callback) {
  container.innerHTML = "";

  if (!items || items.length === 0) {
    return;
  }

  const heading = document.createElement("span");

  heading.className = "ai-label";
  heading.textContent = label;

  container.appendChild(heading);

  items.forEach(function (item) {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "ai-suggestion";
    button.textContent = item;

    button.addEventListener("click", function () {
      callback(item);
    });

    container.appendChild(button);
  });
}

// Predictive typing
async function getTypingSuggestions(text) {
  const requestId = ++typingRequestId;

  try {
    const response = await axios.post(
      `${API_URL}/ai/typing-suggestions`,
      {
        text: text,
        recentMessages: getRecentChatContext(),
        style: aiTone.value,
      },
      {
        headers: {
          Authorization: token,
        },
      }
    );

    // Ignore an old response if the user has typed more
    if (requestId !== typingRequestId) {
      return;
    }

    if (messageInput.value.trim() !== text) {
      return;
    }

    showAISuggestions(
      typingSuggestions,
      response.data.suggestions,
      "✨ AI suggestions",
      function (suggestion) {
        const currentText = messageInput.value.trim();

        messageInput.value =
          currentText +
          (currentText.endsWith(" ") ? "" : " ") +
          suggestion;

        messageInput.focus();

        clearTypingSuggestions();
      }
    );
  } catch (err) {
    console.log("Typing AI error:", err);
  }
}

// Wait until the user pauses typing
messageInput.addEventListener("input", function () {
  clearTimeout(typingTimer);

  const text = messageInput.value.trim();

  clearTypingSuggestions();

  if (text.length < 3) {
    typingRequestId++;
    return;
  }

  typingTimer = setTimeout(function () {
    getTypingSuggestions(text);
  }, 700);
});

// Generate smart replies for an incoming message
async function getSmartReplies(messageText) {
  const requestId = ++replyRequestId;

  try {
    const response = await axios.post(
      `${API_URL}/ai/smart-replies`,
      {
        message: messageText,
        recentMessages: getRecentChatContext(),
        style: aiTone.value,
      },
      {
        headers: {
          Authorization: token,
        },
      }
    );

    // Ignore old responses
    if (requestId !== replyRequestId) {
      return;
    }

    showAISuggestions(
      smartReplies,
      response.data.replies,
      "💬 Quick replies",
      function (reply) {
        messageInput.value = reply;

        messageInput.focus();

        clearSmartReplies();
      }
    );
  } catch (err) {
    console.log("Smart reply AI error:", err);
  }
}

// Change tone and clear old suggestions
aiTone.addEventListener("change", function () {
  clearTypingSuggestions();
  clearSmartReplies();

  typingRequestId++;
  replyRequestId++;
});

// Generate a unique personal room ID
function generateRoomId(email1, email2) {
  return [email1, email2].sort().join("-");
}

// Display messages, images, videos and files
function displayMessage(data) {
  const message = document.createElement("div");

  if (Number(data.userId) === currentUserId) {
    message.className = "message sent";
  } else {
    message.className = "message received";
  }

  const content = document.createElement("div");
  content.className = "message-content";

  // Image message
  if (data.type === "image" && data.mediaUrl) {
    const img = document.createElement("img");

    img.src = data.mediaUrl;
    img.alt = data.fileName || "Shared image";
    img.className = "shared-image";

    content.appendChild(img);
  }

  // Video message
  else if (data.type === "video" && data.mediaUrl) {
    const video = document.createElement("video");

    video.src = data.mediaUrl;
    video.controls = true;
    video.className = "shared-video";

    content.appendChild(video);
  }

  // Other file
  else if (data.type === "file" && data.mediaUrl) {
    const link = document.createElement("a");

    link.href = data.mediaUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "📎 " + (data.fileName || "Download file");

    content.appendChild(link);
  }

  // Normal text message
  else {
    content.appendChild(document.createTextNode(data.message || ""));
  }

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

// Load personal chat history
async function getMessages(roomId) {
  try {
    const response = await axios.get(
      `${API_URL}/message/get?roomId=${encodeURIComponent(roomId)}`,
      {
        headers: {
          Authorization: token,
        },
      }
    );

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
socket = io(API_URL, {
  auth: {
    token: token,
  },
});

// Rejoin the correct chat after reconnecting
socket.on("connect", function () {
  console.log("Connected to Socket.IO:", socket.id);

  if (currentRoom) {
    socket.emit("join-room", currentRoom);
  }

  if (currentGroupId) {
    socket.emit("join-group", currentGroupId);
  }
});

socket.on("connect_error", function (err) {
  console.log("Socket connection error:", err.message);
});

// Search and open personal chat
searchChats.addEventListener("keydown", async function (e) {
  if (e.key !== "Enter") return;

  e.preventDefault();

  const otherEmail = searchChats.value.trim();

  if (!otherEmail) return;

  try {
    const response = await axios.get(
      `${API_URL}/user/find?email=${encodeURIComponent(otherEmail)}`,
      {
        headers: {
          Authorization: token,
        },
      }
    );

    const otherUser = response.data.user;

    if (Number(otherUser.id) === currentUserId) {
      alert("You cannot chat with yourself.");
      return;
    }

    const roomId = generateRoomId(currentUserEmail, otherUser.email);

    // Leave previous personal room
    if (currentRoom) {
      socket.emit("leave-room", currentRoom);
    }

    // Leave previous group
    if (currentGroupId) {
      socket.emit("leave-group", currentGroupId);
    }

    // Clear old AI suggestions and pending requests
    clearAIForChatSwitch();

    currentRoom = roomId;
    currentGroupId = null;
    currentOtherUserId = otherUser.id;

    localStorage.setItem("roomName", roomId);
    localStorage.setItem("otherUserEmail", otherUser.email);

    document.getElementById("headerName").innerText = otherUser.name;

    document.getElementById("headerAvatar").innerText = otherUser.name
      .charAt(0)
      .toUpperCase();

    messages.innerHTML = "";

    socket.emit("join-room", roomId);

    await getMessages(roomId);

    searchChats.value = "";

    console.log("Joined personal room:", roomId);
  } catch (err) {
    alert(
      err.response ? err.response.data.message : "Unable to connect to server"
    );
  }
});

// Send normal text message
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

  clearTimeout(typingTimer);

  typingRequestId++;
  replyRequestId++;

  clearTypingSuggestions();
  clearSmartReplies();

  messageInput.value = "";
});

// Receive personal messages
socket.on("Message", function (data) {
  if (data.roomId !== currentRoom) return;

  displayMessage(data);

  // Generate replies only for messages from other users
  if (
    Number(data.userId) !== currentUserId &&
    data.type !== "image" &&
    data.type !== "video" &&
    data.type !== "file"
  ) {
    getSmartReplies(data.message);
  }
});

// Receive group messages
socket.on("GroupMessage", function (data) {
  if (!currentGroupId) return;

  if (data.roomId !== `group-${currentGroupId}`) return;

  displayMessage(data);

  // Generate replies for messages from other group members
  if (
    Number(data.userId) !== currentUserId &&
    data.type !== "image" &&
    data.type !== "video" &&
    data.type !== "file"
  ) {
    getSmartReplies(data.message);
  }
});

// -----------------------------
// FILE UPLOAD FUNCTIONALITY
// -----------------------------

// Open file selector
attachBtn.addEventListener("click", function () {
  fileInput.click();
});

// Upload selected file
fileInput.addEventListener("change", async function () {
  const file = fileInput.files[0];

  if (!file) return;

  if (!currentRoom && !currentGroupId) {
    alert("Open a chat first.");

    fileInput.value = "";

    return;
  }

  const formData = new FormData();

  formData.append("file", file);

  // Identify chat type
  if (currentGroupId) {
    formData.append("chatType", "group");
    formData.append("groupId", currentGroupId);
  } else {
    formData.append("chatType", "personal");
    formData.append("otherUserId", currentOtherUserId);
  }

  try {
    attachBtn.disabled = true;
    attachBtn.textContent = "…";

    const response = await axios.post(`${API_URL}/media/upload`, formData, {
      headers: {
        Authorization: token,
      },
    });

    console.log("File uploaded:", response.data);

    // The server broadcasts the message through Socket.IO.
    // Therefore, don't manually display it again here.
  } catch (err) {
    console.log("Upload error:", err);

    alert(err.response?.data?.message || "File upload failed");
  } finally {
    attachBtn.disabled = false;
    attachBtn.textContent = "＋";

    fileInput.value = "";
  }
});

// -----------------------------
// GROUP CHAT FUNCTIONALITY
// -----------------------------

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

// Create a group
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
      `${API_URL}/group/create`,
      {
        name: name,
        emails: emails,
      },
      {
        headers: {
          Authorization: token,
        },
      }
    );

    alert("Group created successfully!");

    createGroupForm.reset();
    createGroupDialog.close();

    await loadGroups();

    await openGroup(response.data.group);
  } catch (err) {
    alert(err.response ? err.response.data.message : "Unable to create group");
  }
});

// Load all groups
async function loadGroups() {
  try {
    const response = await axios.get(`${API_URL}/group/all`, {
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
  }

  // Leave previous group
  if (currentGroupId) {
    socket.emit("leave-group", currentGroupId);
  }

  // Clear old AI suggestions and pending requests
  clearAIForChatSwitch();

  currentRoom = null;
  currentOtherUserId = null;
  currentGroupId = group.id;

  document.getElementById("headerName").innerText = group.name;

  document.getElementById("headerAvatar").innerText = group.name
    .charAt(0)
    .toUpperCase();

  messages.innerHTML = "";

  socket.emit("join-group", group.id);

  try {
    const response = await axios.get(`${API_URL}/group/${group.id}/messages`, {
      headers: {
        Authorization: token,
      },
    });

    if (currentGroupId !== group.id) return;

    response.data.messages.forEach(function (data) {
      displayMessage(data);
    });
  } catch (err) {
    console.log("Error loading group messages:", err);
  }
}

// Show group errors
socket.on("group-error", function (message) {
  alert(message);
});

// Load groups when page opens
loadGroups();
