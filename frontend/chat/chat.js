
const messages = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const searchChats = document.getElementById("searchChats");

const chatItems = document.querySelectorAll(".chat-item");

const token = localStorage.getItem("token");

// Check whether user is logged in
if (!token) {
    window.location.href = "../login/login.html";
}

// Get current user's ID from JWT token
let currentUserId;

try {
    const tokenPayload = token.split(".")[1];
    const decodedPayload = JSON.parse(
        atob(tokenPayload.replace(/-/g, "+").replace(/_/g, "/"))
    );

    currentUserId = decodedPayload.userId;

} catch (err) {
    console.log("Invalid token");
    localStorage.removeItem("token");
    window.location.href = "../login/login.html";
}


// Display a message on the screen
function displayMessage(data) {

    const message = document.createElement("div");

    // Check whether this message belongs to current user
    if (data.userId === currentUserId) {
        message.className = "message sent";
    } else {
        message.className = "message received";
    }

    const content = document.createElement("div");
    content.className = "message-content";

    content.textContent = data.message;

    const time = document.createElement("small");

    time.textContent = new Date(
        data.createdAt
    ).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });

    content.appendChild(time);
    message.appendChild(content);

    messages.appendChild(message);

}


// Get old messages from database
async function getMessages() {

    try {

        const response = await axios.get(
            "http://localhost:3000/message/get",
            {
                headers: {
                    Authorization: token
                }
            }
        );

        messages.innerHTML = "";

        response.data.messages.forEach(function (data) {
            displayMessage(data);
        });

        messages.scrollTop = messages.scrollHeight;

    } catch (err) {
        console.log("Error fetching messages:", err);
    }

}


// First fetch old messages
getMessages().then(function () {

    // Connect to Socket.io after loading old messages
    const socket = io("http://localhost:3000", {
        auth: {
            token: token
        }
    });

    socket.on("connect", function () {
        console.log("Connected to Socket.io:", socket.id);
    });

    socket.on("connect_error", function (err) {
        console.log("Socket connection error:", err.message);
    });


    // Send message
    messageForm.addEventListener("submit", function (e) {

        e.preventDefault();

        const text = messageInput.value.trim();

        if (text === "") {
            return;
        }

        socket.emit("send-message", text);

        messageInput.value = "";

    });


    // Receive live messages
    socket.on("receive-message", function (data) {

        displayMessage(data);

        messages.scrollTop = messages.scrollHeight;

    });

});


// Search conversations
searchChats.addEventListener("input", function () {

    const searchText = searchChats.value.toLowerCase();

    chatItems.forEach(function (item) {

        const name = item.dataset.name.toLowerCase();

        if (name.includes(searchText)) {
            item.style.display = "flex";
        } else {
            item.style.display = "none";
        }

    });

});


// Change selected contact
chatItems.forEach(function (item) {

    item.addEventListener("click", function () {

        chatItems.forEach(function (chat) {
            chat.classList.remove("active");
        });

        item.classList.add("active");

        document.getElementById("headerName").innerText =
            item.dataset.name;

        document.getElementById("headerAvatar").innerText =
            item.dataset.name.charAt(0);

    });

});
