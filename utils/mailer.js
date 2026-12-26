import nodemailer from 'nodemailer';
import config from 'config';

let transporter;

const getTransporter = () => {
    if (!transporter) {
        transporter = nodemailer.createTransport(config.get('mail'));
    }
    return transporter;
};

export default {
    sendMail(mailOptions) {
        return getTransporter().sendMail(mailOptions);
    }
};
