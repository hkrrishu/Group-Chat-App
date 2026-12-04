
const messages = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const searchChats = document.getElementById("searchChats");

const chatItems = document.querySelectorAll(".chat-item");

const token = localStorage.getItem("token");

// Check whether the user is logged in.
if (!token) {
    window.location.href = "../login/login.html";
}

// Automatically scroll to the latest message.
messages.scrollTop = messages.scrollHeight;


// Send message to backend.
messageForm.addEventListener("submit", async function (e) {
    e.preventDefault();

    const text = messageInput.value.trim();

    if (text === "") {
        return;
    }

    try {
        const response = await axios.post(
            "http://localhost:3000/message/send",
            {
                message: text
            },
            {
                headers: {
                    Authorization: token
                }
            }
        );

        // Create message element.
        const message = document.createElement("div");
        message.className = "message sent";

        const content = document.createElement("div");
        content.className = "message-content";

        content.textContent = response.data.data.message;

        const time = document.createElement("small");

        time.textContent = new Date(
            response.data.data.createdAt
        ).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        }) + " ✓✓";

        content.appendChild(time);
        message.appendChild(content);

        messages.appendChild(message);

        // Clear input after successful API response.
        messageInput.value = "";

        // Scroll to latest message.
        messages.scrollTop = messages.scrollHeight;

    } catch (err) {
        console.log(err);

        alert(
            err.response
                ? err.response.data.message
                : "Unable to connect to server"
        );
    }
});


// Search conversations.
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


// Change selected contact.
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

// Get all messages from database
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

            const message = document.createElement("div");
            message.className = "message sent";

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
        });

        messages.scrollTop = messages.scrollHeight;

    } catch (err) {
        console.log(err);
    }
}

getMessages();