const token = localStorage.getItem("token");

const mainAction = document.getElementById("mainAction");
const secondAction = document.getElementById("secondAction");
const loginLink = document.getElementById("loginLink");
const signupLink = document.getElementById("signupLink");

if (token) {
  mainAction.innerText = "Open Chat →";
  mainAction.href = "chat/chat.html";

  secondAction.innerText = "Logout";

  secondAction.addEventListener("click", function (e) {
    e.preventDefault();

    localStorage.removeItem("token");
    window.location.reload();
  });

  loginLink.style.display = "none";
  signupLink.style.display = "none";
}
