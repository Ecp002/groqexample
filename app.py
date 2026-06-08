import os
from flask import Flask, render_template, request, Response, jsonify
from dotenv import load_dotenv
from groq import Groq

# Load environment variables
load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "groq_chatbot_default_secret")

# Verify API key is present
api_key = os.getenv("GROQ_API_KEY")
if not api_key:
    print("WARNING: GROQ_API_KEY is not set in the environment.")

# Initialize the Groq client
# The client automatically uses the GROQ_API_KEY environment variable.
client = Groq()

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json() or {}
    messages = data.get("messages", [])
    model = data.get("model", "llama-3.3-70b-versatile")
    
    if not messages:
        return jsonify({"error": "No messages provided"}), 400

    def generate():
        try:
            completion = client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.7,
                max_completion_tokens=2048,
                top_p=1,
                stream=True,
                stop=None
            )
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
        except Exception as e:
            yield f"\n[Error connecting to Groq API: {str(e)}]"

    return Response(generate(), mimetype="text/plain")

if __name__ == "__main__":
    app.run(debug=True, port=5000)
