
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
        minute: "2-digit"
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
                    Authorization: token
                }
            }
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
        token: token
    }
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
                    Authorization: token
                }
            }
        );

        const otherUser = response.data.user;

        // Generate the unique room ID
        const roomId = generateRoomId(
            currentUserEmail,
            otherUser.email
        );

        // Leave the previous room
        if (currentRoom) {
            socket.emit("leave-room", currentRoom);
        }

        // Set the new room
        currentRoom = roomId;

        localStorage.setItem("roomName", roomId);
        localStorage.setItem("otherUserEmail", otherUser.email);

        // Update chat header
        document.getElementById("headerName").innerText = otherUser.name;
        document.getElementById("headerAvatar").innerText =
            otherUser.name.charAt(0).toUpperCase();

        // Join the new room
        socket.emit("join-room", roomId);

        // Clear old messages and load this room's messages
        messages.innerHTML = "";
        await getMessages(roomId);

        searchChats.value = "";

        console.log("Joined room:", roomId);

    } catch (err) {
        alert(
            err.response
                ? err.response.data.message
                : "Unable to connect to server"
        );
    }
});


// Send message to the selected room
messageForm.addEventListener("submit", function (e) {
    e.preventDefault();

    const text = messageInput.value.trim();

    if (!text) return;

    if (!currentRoom) {
        alert("Search for a user's email first.");
        return;
    }

    socket.emit("sendMessage", {
        message: text
    });

    messageInput.value = "";
});


// Receive messages from the selected room
socket.on("Message", function (data) {
    // Ignore messages from other rooms
    if (data.roomId !== currentRoom) return;

    displayMessage(data);
});
