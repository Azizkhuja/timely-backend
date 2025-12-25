export class Timely {
    static async sendPush(apiKey, { token, title, body }) {
        const response = await fetch('YOUR_RENDER_URL/send-notification', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey
            },
            body: JSON.stringify({ token, title, body })
        });
        return response.json();
    }
}
