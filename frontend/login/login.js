const loginForm = document.getElementById("loginForm");
const message = document.getElementById("message");

loginForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  const identifier = e.target.identifier.value;
  const password = e.target.password.value;

  try {
    const response = await axios.post("http://localhost:3000/user/login", {
      identifier,
      password,
    });

    localStorage.setItem("token", response.data.token);
    localStorage.setItem("userId", response.data.userId);
    localStorage.setItem("email", response.data.email);

    message.style.color = "#55d69e";
    message.innerText = response.data.message;

    window.location.href = "../chat/chat.html";
  } catch (err) {
    message.style.color = "#ff6b6b";

    message.innerText = err.response
      ? err.response.data.message
      : "Unable to connect to server";
  }
});
