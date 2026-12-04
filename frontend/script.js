const form = document.getElementById('contactForm');
const responseMessage = document.getElementById('response');
const apiBaseUrl = `${window.location.protocol === 'file:' ? 'http:' : window.location.protocol}//${window.location.hostname || 'localhost'}:3000`;

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    responseMessage.textContent = 'Sending message...';

    const payload = {
        name: document.getElementById('name').value,
        email: document.getElementById('email').value,
        message: document.getElementById('message').value
    };

    try {
        const response = await fetch(`${apiBaseUrl}/contact`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
        const result = await response.json();

        responseMessage.textContent = result.message ||
            (response.ok ? 'Message sent successfully!' : 'Unable to send message.');

        if (response.ok) {
            form.reset();
        }
    } catch (error) {
        responseMessage.textContent =
            'Unable to send message. Please check that the server is running.';
    } finally {
        submitButton.disabled = false;
    }
});
