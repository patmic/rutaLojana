package api

import (
	"encoding/base64"
	"fmt"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"time"
)

type Mailer struct{ Addr, From, User, Password string }

// Send usa STARTTLS cuando el servidor lo ofrece. smtp.PlainAuth se niega a
// mandar la contraseña por una conexión sin cifrar.
func (m Mailer) Send(to, subject, body string) error {
	from, err := mail.ParseAddress(m.From)
	if err != nil {
		return err
	}
	host, _, err := net.SplitHostPort(m.Addr)
	if err != nil {
		return err
	}
	var auth smtp.Auth
	if m.User != "" {
		auth = smtp.PlainAuth("", m.User, m.Password, host)
	}
	msg := fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\n"+
		"Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n%s\r\n",
		from.String(), (&mail.Address{Address: to}).String(), mime.QEncoding.Encode("utf-8", subject),
		time.Now().Format(time.RFC1123Z), base64.StdEncoding.EncodeToString([]byte(body)))
	return smtp.SendMail(m.Addr, auth, from.Address, []string{to}, []byte(msg))
}
